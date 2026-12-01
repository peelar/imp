// Dictation into the composer, with Apple's recognizer, on this Mac where it can (the shell's dictation.ts reads it).
// On macOS 26 and later, uses SpeechAnalyzer with DictationTranscriber for higher on-device accuracy and punctuation;
// falls back to SFSpeechRecognizer on earlier macOS versions or unsupported locales. While it listens, the words of
// the utterance under way come as `interim`; when the recognizer settles an utterance (a pause, or the person
// stopping), they come once as `final`, which the shell adds to the draft, and listening goes on until the person
// stops. Every change is the helper's `heard` event.
//
// Under an agent (the walkthrough) no microphone opens: it hears a fixed sentence.
import AVFoundation
import Foundation
import Speech

final class Dictation {
    private let context: HelperContext
    private let engine = AVAudioEngine()
    private var recognizer: SFSpeechRecognizer?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var modernStop: (() -> Void)?
    private var listening = false
    private var unsure = ""

    init(context: HelperContext) { self.context = context }

    func handle(_ verb: String, reply: @escaping (Result<[String: Any], Error>) -> Void) {
        switch verb {
        case "start": start(reply)
        case "stop": stop(abort: false); reply(.success([:]))
        case "abort": stop(abort: true); reply(.success([:]))
        default: reply(.failure(HelperRefusal("unknown dictation request")))
        }
    }

    private func heard(final: String = "", state: String = "listening", error: String = "") {
        context.send("heard", ["final": final, "interim": unsure, "state": state, "error": error])
    }

    private func start(_ reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard !listening else { return reply(.success(["ok": true, "error": ""])) }
        if context.agent {
            listening = true
            unsure = "Add a todo"
            heard()
            return reply(.success(["ok": true, "error": ""]))
        }
        SFSpeechRecognizer.requestAuthorization { status in
            DispatchQueue.main.async {
                guard status == .authorized else { return reply(.success(["ok": false, "error": "not-allowed"])) }
                AVCaptureDevice.requestAccess(for: .audio) { allowed in
                    DispatchQueue.main.async {
                        guard allowed else { return reply(.success(["ok": false, "error": "not-allowed"])) }
                        self.beginListening(reply)
                    }
                }
            }
        }
    }

    private func beginListening(_ reply: @escaping (Result<[String: Any], Error>) -> Void) {
        if #available(macOS 26, *) {
            Task { @MainActor in
                if await self.tryModernListen() {
                    reply(.success(["ok": true, "error": ""]))
                    return
                }
                self.startLegacy(reply)
            }
            return
        }
        startLegacy(reply)
    }

    private func startLegacy(_ reply: @escaping (Result<[String: Any], Error>) -> Void) {
        do {
            try listenLegacy()
            reply(.success(["ok": true, "error": ""]))
        } catch {
            reply(.success(["ok": false, "error": "audio-capture"]))
        }
    }

    /// Streams microphone audio into macOS 26's on-device SpeechAnalyzer + DictationTranscriber.
    @available(macOS 26, *)
    @MainActor
    private func tryModernListen() async -> Bool {
        guard let supported = await DictationTranscriber.supportedLocale(equivalentTo: .current) else {
            return false
        }
        let transcriber = DictationTranscriber(
            locale: supported,
            contentHints: [],
            transcriptionOptions: [.punctuation],
            reportingOptions: [.volatileResults],
            attributeOptions: []
        )
        guard await AssetInventory.status(forModules: [transcriber]) == .installed else {
            // Download in the background for next time, and use SFSpeechRecognizer right now so dictation starts immediately.
            Task {
                if let req = try? await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
                    try? await req.downloadAndInstall()
                }
            }
            return false
        }
        guard let analyzerFormat = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
            return false
        }
        let input = engine.inputNode
        let micFormat = input.outputFormat(forBus: 0)
        guard micFormat.sampleRate > 0, micFormat.channelCount > 0,
              let converter = AVAudioConverter(from: micFormat, to: analyzerFormat) else {
            return false
        }

        let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream()
        let analyzer = SpeechAnalyzer(modules: [transcriber])

        input.installTap(onBus: 0, bufferSize: 2048, format: micFormat) { buffer, _ in
            let ratio = analyzerFormat.sampleRate / micFormat.sampleRate
            let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 16
            guard let converted = AVAudioPCMBuffer(pcmFormat: analyzerFormat, frameCapacity: capacity) else { return }
            var provided = false
            var error: NSError?
            converter.convert(to: converted, error: &error) { _, status in
                if provided {
                    status.pointee = .noDataNow
                    return nil
                }
                provided = true
                status.pointee = .haveData
                return buffer
            }
            if error == nil, converted.frameLength > 0 {
                continuation.yield(AnalyzerInput(buffer: converted))
            }
        }

        do {
            engine.prepare()
            try engine.start()
            try await analyzer.start(inputSequence: stream)
        } catch {
            input.removeTap(onBus: 0)
            engine.stop()
            continuation.finish()
            return false
        }

        listening = true
        unsure = ""
        heard()

        let reader = Task { @MainActor in
            do {
                for try await result in transcriber.results {
                    guard self.listening else { break }
                    let words = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
                    if result.isFinal {
                        self.unsure = ""
                        if !words.isEmpty { self.heard(final: words) }
                    } else {
                        self.unsure = words
                        self.heard()
                    }
                }
            } catch {
                if self.listening { self.finish(error: "\(error.localizedDescription)") }
            }
        }

        modernStop = {
            continuation.finish()
            reader.cancel()
            Task { try? await analyzer.finalizeAndFinishThroughEndOfInput() }
        }
        return true
    }

    private func listenLegacy() throws {
        guard let made = SFSpeechRecognizer(locale: .current) ?? SFSpeechRecognizer(), made.isAvailable else {
            throw HelperRefusal("no recognizer")
        }
        recognizer = made
        let input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw HelperRefusal("no microphone") }
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
            self?.request?.append(buffer)
        }
        engine.prepare()
        try engine.start()
        listening = true
        utterance()
    }

    /// A new utterance: the words heard from now until the recognizer settles them.
    private func utterance() {
        guard let recognizer else { return }
        let made = SFSpeechAudioBufferRecognitionRequest()
        made.shouldReportPartialResults = true
        made.addsPunctuation = true
        // On this Mac when it can: the audio then never leaves it.
        if recognizer.supportsOnDeviceRecognition { made.requiresOnDeviceRecognition = true }
        request = made
        unsure = ""
        task = recognizer.recognitionTask(with: made) { [weak self] result, error in
            DispatchQueue.main.async { self?.recognized(result, error) }
        }
    }

    private func recognized(_ result: SFSpeechRecognitionResult?, _ error: Error?) {
        guard listening else { return }
        if let result {
            unsure = result.bestTranscription.formattedString
            if result.isFinal {
                let words = unsure
                unsure = ""
                heard(final: words)
                return utterance()
            }
            return heard()
        }
        if let error {
            // A silence long enough ends the recognition with nothing to say: listening simply goes on.
            let code = (error as NSError).code
            if code == 1110 || code == 216 { return utterance() }
            finish(error: "\(error.localizedDescription)")
        }
    }

    /// Stops listening. `abort` drops the words not yet settled; otherwise they come as the last `final`.
    func stop(abort: Bool) {
        guard listening else { return }
        let words = abort ? "" : unsure
        unsure = ""
        listening = false
        modernStop?()
        modernStop = nil
        task?.cancel()
        task = nil
        request?.endAudio()
        request = nil
        if !context.agent {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
        }
        heard(final: words, state: "ended")
    }

    private func finish(error: String) {
        listening = false
        modernStop?()
        modernStop = nil
        task = nil
        request = nil
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        unsure = ""
        heard(state: "failed", error: error)
    }
}
