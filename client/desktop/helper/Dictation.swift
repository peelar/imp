// Dictation into the composer, with Apple's recognizer, on this Mac where it can (the shell's dictation.ts reads it).
// While it listens, the words of the utterance under way come as `interim`; when the recognizer settles an utterance
// (a pause, or the person stopping), they come once as `final`, which the shell adds to the draft, and listening goes
// on with a new utterance until the person stops. Every change is the helper's `heard` event.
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
                        do {
                            try self.listen()
                            reply(.success(["ok": true, "error": ""]))
                        } catch {
                            reply(.success(["ok": false, "error": "audio-capture"]))
                        }
                    }
                }
            }
        }
    }

    private func listen() throws {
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
        task = nil
        request = nil
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        unsure = ""
        heard(state: "failed", error: error)
    }
}
