// Transcribing a meeting on this Mac: each track's file through Apple's recognizer, which never sends the audio
// anywhere: SpeechAnalyzer on macOS 26 and later (SpeechTranscriber, else DictationTranscriber, its model downloaded
// once by macOS), else SFSpeechRecognizer told to stay on the device. The two tracks' sentences are merged by when they were said, each
// labelled with its speaker. Split from Meetings.swift, which owns the meeting; this file only turns audio into words.
import AVFoundation
import CoreMedia
import Foundation
import Speech

/// One sentence, by who said it and when, in seconds from the meeting's start.
struct Said {
    let at: Double
    let speaker: String
    let text: String
}

enum MeetingTranscriber {
    /// The meeting's tracks as one transcript, the earliest words first.
    static func transcribe(_ tracks: [(speaker: String, url: URL)], locale: Locale) async throws -> [Said] {
        var all: [Said] = []
        for track in tracks {
            all += try await transcribe(track.url, speaker: track.speaker, locale: locale)
        }
        return all.sorted { $0.at < $1.at }
    }

    private static func transcribe(_ url: URL, speaker: String, locale: Locale) async throws -> [Said] {
        if #available(macOS 26, *), let said = try await analyzed(url, speaker: speaker, locale: locale) { return said }
        return try await recognized(url, speaker: speaker, locale: locale)
    }

    /// SpeechAnalyzer with SpeechTranscriber, or DictationTranscriber where this Mac lacks the first (as Exact's
    /// speech recognition does); nil when this Mac has neither for the locale, so SFSpeechRecognizer tries.
    @available(macOS 26, *)
    private static func analyzed(_ url: URL, speaker: String, locale: Locale) async throws -> [Said]? {
        let module: any SpeechModule
        if let supported = await SpeechTranscriber.supportedLocale(equivalentTo: locale) {
            module = SpeechTranscriber(locale: supported, transcriptionOptions: [], reportingOptions: [], attributeOptions: [.audioTimeRange])
        } else if let supported = await DictationTranscriber.supportedLocale(equivalentTo: locale) {
            module = DictationTranscriber(locale: supported, contentHints: [], transcriptionOptions: [.punctuation], reportingOptions: [], attributeOptions: [.audioTimeRange])
        } else {
            return nil
        }
        if await AssetInventory.status(forModules: [module]) != .installed,
           let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
            try await request.downloadAndInstall()
        }
        let analyzer = try await SpeechAnalyzer(inputAudioFile: AVAudioFile(forReading: url), modules: [module], finishAfterFile: true)
        var said: [Said] = []
        func add(_ text: AttributedString, _ range: CMTimeRange) {
            let words = String(text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !words.isEmpty else { return }
            said.append(Said(at: range.start.isNumeric ? range.start.seconds : 0, speaker: speaker, text: words))
        }
        if let m = module as? SpeechTranscriber {
            for try await result in m.results where result.isFinal { add(result.text, result.range) }
        } else if let m = module as? DictationTranscriber {
            for try await result in m.results where result.isFinal { add(result.text, result.range) }
        }
        withExtendedLifetime(analyzer) {}
        return said
    }

    private static func recognized(_ url: URL, speaker: String, locale: Locale) async throws -> [Said] {
        guard let recognizer = SFSpeechRecognizer(locale: locale), recognizer.supportsOnDeviceRecognition else {
            throw MeetingError("This Mac has no on-device recognizer for \(locale.identifier).")
        }
        if SFSpeechRecognizer.authorizationStatus() == .notDetermined {
            await withCheckedContinuation { done in SFSpeechRecognizer.requestAuthorization { _ in done.resume() } }
        }
        guard SFSpeechRecognizer.authorizationStatus() == .authorized else {
            throw MeetingError("Speech recognition is not allowed for Imp in System Settings.")
        }
        let request = SFSpeechURLRecognitionRequest(url: url)
        request.requiresOnDeviceRecognition = true
        request.addsPunctuation = true
        let result: SFSpeechRecognitionResult = try await withCheckedThrowingContinuation { done in
            var answered = false
            recognizer.recognitionTask(with: request) { result, error in
                guard !answered else { return }
                if let error { answered = true; return done.resume(throwing: error) }
                if let result, result.isFinal { answered = true; done.resume(returning: result) }
            }
        }
        // SFSpeechRecognizer gives one text with timed segments: a sentence ends at its punctuation.
        var said: [Said] = [], words: [String] = [], start = 0.0
        for segment in result.bestTranscription.segments {
            if words.isEmpty { start = segment.timestamp }
            words.append(segment.substring)
            if let last = segment.substring.last, ".?!".contains(last) {
                said.append(Said(at: start, speaker: speaker, text: words.joined(separator: " ")))
                words = []
            }
        }
        if !words.isEmpty { said.append(Said(at: start, speaker: speaker, text: words.joined(separator: " "))) }
        return said
    }

    /// The transcript as the imp reads it: one line a sentence, `[mm:ss] Speaker: words`, a speaker's sentences in a
    /// row joined into one turn.
    static func lines(_ said: [Said]) -> String {
        var turns: [(at: Double, speaker: String, text: String)] = []
        for s in said {
            if let last = turns.last, last.speaker == s.speaker {
                turns[turns.count - 1].text += " " + s.text
            } else {
                turns.append((s.at, s.speaker, s.text))
            }
        }
        return turns.map { String(format: "[%02d:%02d] %@: %@", Int($0.at) / 60, Int($0.at) % 60, $0.speaker, $0.text) }.joined(separator: "\n")
    }
}
