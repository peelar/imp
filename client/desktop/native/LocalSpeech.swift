// Transcribing a recording with a downloaded open model (SpeechModels.swift), through transcribe.cpp: its C API is
// transcribe/transcribe.h, its libraries sit in `transcribe/` beside the helper (client/desktop/build.ts), and it runs
// on the Mac's GPU through Metal where there is one. Nothing leaves the Mac.
//
// A track is read as 16 kHz mono and transcribed two minutes at a time, each piece cut at its quietest moment near the
// end, so a word is never split and an hour's meeting needs no more memory than two minutes of it. Words come back
// timed; a sentence ends at its punctuation, as MeetingTranscriber's other recognizers do.
import AVFoundation
import Foundation

enum LocalSpeech {
    private static let rate = 16_000.0
    private static let piece = Int(rate) * 120
    /// How far back from a piece's end its cut may move to find a pause.
    private static let leeway = Int(rate) * 5

    private static let backends: transcribe_status = transcribe_init_backends_default()

    /// The tracks' sentences, by speaker, with the model at `model`.
    static func transcribe(_ tracks: [(speaker: String, url: URL)], model: URL, language: String) async throws -> [Said] {
        try await Task.detached(priority: .userInitiated) {
            guard LocalSpeech.backends == TRANSCRIBE_OK else { throw MeetingError("The speech engine couldn't start on this Mac.") }
            var session: OpaquePointer?
            let opened = transcribe_open(model.path, nil, nil, &session)
            guard opened == TRANSCRIBE_OK, let session else {
                throw MeetingError("The speech model couldn't be opened: \(String(cString: transcribe_status_string(Int32(opened.rawValue))))")
            }
            defer { transcribe_close(session) }
            var said: [Said] = []
            for track in tracks {
                said += try LocalSpeech.run(session, LocalSpeech.samples(track.url), speaker: track.speaker, language: language)
            }
            return said
        }.value
    }

    /// The track's sentences, a piece at a time.
    private static func run(_ session: OpaquePointer, _ audio: [Float], speaker: String, language: String) throws -> [Said] {
        var said: [Said] = [], start = 0
        while start < audio.count {
            let end = cut(audio, from: start)
            said += try sentences(session, Array(audio[start..<end]), at: Double(start) / rate, speaker: speaker, language: language)
            start = end
        }
        return said
    }

    /// Where the piece from `start` ends: its full length, moved back to the quietest tenth of a second in its last
    /// seconds, or the end of the audio.
    private static func cut(_ audio: [Float], from start: Int) -> Int {
        let end = start + piece
        guard end < audio.count else { return audio.count }
        let window = Int(rate) / 10
        var best = end, quietest = Float.infinity
        var at = end - leeway
        while at + window <= end {
            var energy: Float = 0
            for i in at..<(at + window) { energy += audio[i] * audio[i] }
            if energy < quietest { quietest = energy; best = at + window / 2 }
            at += window / 2
        }
        return best
    }

    private static func sentences(_ session: OpaquePointer, _ pcm: [Float], at offset: Double, speaker: String, language: String) throws -> [Said] {
        var params = transcribe_run_params()
        transcribe_run_params_init(&params)
        params.timestamps = TRANSCRIBE_TIMESTAMPS_WORD
        let status = language.withCString { code -> transcribe_status in
            params.language = code
            return pcm.withUnsafeBufferPointer { transcribe_run(session, $0.baseAddress, Int32($0.count), &params) }
        }
        guard status == TRANSCRIBE_OK else {
            throw MeetingError("The speech model couldn't transcribe the meeting: \(String(cString: transcribe_status_string(Int32(status.rawValue))))")
        }
        var said: [Said] = [], words: [String] = [], start = 0.0
        for i in 0..<transcribe_n_words(session) {
            var word = transcribe_word()
            transcribe_word_init(&word)
            transcribe_get_word(session, i, &word)
            guard let text = word.text.map({ String(cString: $0) })?.trimmingCharacters(in: .whitespaces), !text.isEmpty else { continue }
            if words.isEmpty { start = offset + Double(word.t0_ms) / 1000 }
            words.append(text)
            if let last = text.last, ".?!".contains(last) {
                said.append(Said(at: start, speaker: speaker, text: words.joined(separator: " ")))
                words = []
            }
        }
        if !words.isEmpty { said.append(Said(at: start, speaker: speaker, text: words.joined(separator: " "))) }
        return said
    }

    /// The file's sound as 16 kHz mono samples, as transcribe.cpp takes it.
    private static func samples(_ url: URL) throws -> [Float] {
        let file = try AVAudioFile(forReading: url)
        guard let target = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: 1, interleaved: false),
              let converter = AVAudioConverter(from: file.processingFormat, to: target) else {
            throw MeetingError("The recording couldn't be read.")
        }
        var out: [Float] = []
        out.reserveCapacity(Int(Double(file.length) * rate / file.processingFormat.sampleRate) + 1)
        let chunk: AVAudioFrameCount = 1 << 16
        var done = false
        while !done {
            guard let converted = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: chunk) else { break }
            var error: NSError?
            let status = converter.convert(to: converted, error: &error) { frames, input in
                guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: frames),
                      (try? file.read(into: buffer, frameCount: frames)) != nil, buffer.frameLength > 0 else {
                    input.pointee = .endOfStream
                    return nil
                }
                input.pointee = .haveData
                return buffer
            }
            if let error { throw error }
            if let data = converted.floatChannelData, converted.frameLength > 0 {
                out.append(contentsOf: UnsafeBufferPointer(start: data[0], count: Int(converted.frameLength)))
            }
            done = status == .endOfStream || status == .error || converted.frameLength == 0
        }
        return out
    }
}
