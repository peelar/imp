// The speech models this Mac can transcribe with: open models Imp downloads once and runs here (LocalSpeech.swift),
// and Apple's own recognizer, which macOS keeps. Imp picks one for the Mac's language and starts downloading it as soon
// as the Mac app is set up (`speech.prepare`), so there is no step to choose; Settings → Your Mac lets the person pick
// another (`speech.choose`). The choice and the models are kept in the helper's data folder, under `speech/`. Every change
// sends the helper's `speech` event with the new state.
//
// Each model file is pinned to one revision and checked against its SHA-256 before it is used. The catalog follows Hex's
// (anomalyco/hex, src/transcription/models.rs): Parakeet v3 for the 25 European languages it knows, Parakeet English
// for English, and Whisper large-v3-turbo for every other language.
//
// Under the agent (the walkthrough) nothing is downloaded: the recommended model reads as ready.
import CryptoKit
import Foundation

struct SpeechModel {
    let id: String
    let name: String
    /// One line for the person: what it is good at.
    let about: String
    let url: URL
    let file: String
    let bytes: Int64
    let sha256: String
    /// Language codes it transcribes; empty for every language Whisper knows.
    let languages: Set<String>

    func speaks(_ language: String) -> Bool { languages.isEmpty || languages.contains(language) }
}

enum SpeechCatalog {
    static let parakeetLanguages: Set<String> = [
        "bg", "hr", "cs", "da", "nl", "en", "et", "fi", "fr", "de", "el", "hu", "it", "lv", "lt", "mt",
        "pl", "pt", "ro", "ru", "sk", "sl", "es", "sv", "uk",
    ]

    static let models = [
        SpeechModel(
            id: "parakeet-en", name: "Parakeet English", about: "Fast and accurate, for English.",
            url: URL(string: "https://huggingface.co/handy-computer/parakeet-unified-en-0.6b-gguf/resolve/7e948f21b7bdbac698d3318db9d350f1096f3b6c/parakeet-unified-en-0.6b-Q8_0.gguf")!,
            file: "parakeet-unified-en-0.6b-Q8_0.gguf", bytes: 731_357_568,
            sha256: "4b50b6dd862bf6e346929aaf4f5eaacec003bfa3f56462d6c874b41ef2f38795", languages: ["en"]),
        SpeechModel(
            id: "parakeet-v3", name: "Parakeet v3", about: "Fast and accurate, for 25 European languages.",
            url: URL(string: "https://huggingface.co/handy-computer/parakeet-tdt-0.6b-v3-gguf/resolve/85ac09ea12fc4b1112fa76810059364bc6adc9de/parakeet-tdt-0.6b-v3-Q8_0.gguf")!,
            file: "parakeet-tdt-0.6b-v3-Q8_0.gguf", bytes: 739_508_576,
            sha256: "5859f77944efcd8eafa23a6350731960b2b55b2203df51f319665c807d802cc7", languages: parakeetLanguages),
        SpeechModel(
            id: "whisper-turbo", name: "Whisper Turbo", about: "Slower, for almost any language.",
            url: URL(string: "https://huggingface.co/handy-computer/whisper-large-v3-turbo-gguf/resolve/d222c9f621c1128299248f2ded4d8a1820519780/whisper-large-v3-turbo-Q8_0.gguf")!,
            file: "whisper-large-v3-turbo-Q8_0.gguf", bytes: 886_381_824,
            sha256: "d5e65f2b0828802ae2c231673d31982cebe3a778c95d9494a9f3efee6bd17448", languages: []),
    ]

    /// Apple's recognizer, which needs no download.
    static let apple = "apple"

    /// The Mac's language, as a two- or three-letter code.
    static var language: String {
        Locale.current.language.languageCode?.identifier ?? "en"
    }

    /// The model Imp picks for `language`.
    static func recommended(for language: String) -> SpeechModel {
        let id = language == "en" ? "parakeet-en" : parakeetLanguages.contains(language) ? "parakeet-v3" : "whisper-turbo"
        return models.first { $0.id == id }!
    }
}

final class SpeechModels {
    private let context: HelperContext
    private let folder: URL
    private var choice: String?
    private var downloads: [String: Download] = [:]
    private var failed: [String: String] = [:]
    private var waiting: [String: [CheckedContinuation<URL?, Never>]] = [:]

    init(context: HelperContext) {
        self.context = context
        folder = context.data.appendingPathComponent("speech", isDirectory: true)
        if let data = try? Data(contentsOf: choiceFile),
           let saved = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
           let id = saved["model"] as? String,
           id == SpeechCatalog.apple || SpeechCatalog.models.contains(where: { $0.id == id }) {
            choice = id
        }
    }

    private var choiceFile: URL { folder.appendingPathComponent("choice.json") }
    private var models: URL { folder.appendingPathComponent("models", isDirectory: true) }
    private func path(_ model: SpeechModel) -> URL { models.appendingPathComponent(model.file) }

    /// Does `op` (prepare, choose, cancel or remove; state only reads), and answers the state after it.
    func handle(_ op: String, _ request: [String: Any]) throws -> [String: Any] {
        let id = request["model"] as? String ?? ""
        switch op {
        case "state": break
        case "prepare": prepare()
        case "choose": try choose(id)
        case "cancel": downloads[id]?.cancel()
        case "remove": try remove(id)
        default: throw HelperRefusal("unknown speech request")
        }
        return state()
    }

    /// The model meetings are transcribed with, or nil for Apple's recognizer.
    var chosen: SpeechModel? {
        let id = choice ?? SpeechCatalog.recommended(for: SpeechCatalog.language).id
        return SpeechCatalog.models.first { $0.id == id }
    }

    /// The chosen model's file, waiting for its download if one is under way; nil when it is not on this Mac.
    func ready(_ model: SpeechModel) async -> URL? {
        await withCheckedContinuation { done in
            DispatchQueue.main.async {
                if self.downloads[model.id] != nil {
                    self.waiting[model.id, default: []].append(done)
                } else {
                    done.resume(returning: self.installed(model) ? self.path(model) : nil)
                }
            }
        }
    }

    func downloading(_ model: SpeechModel) -> Bool { downloads[model.id] != nil }

    private func installed(_ model: SpeechModel) -> Bool {
        context.agent
            ? model.id == SpeechCatalog.recommended(for: SpeechCatalog.language).id
            : FileManager.default.fileExists(atPath: path(model).path)
    }

    /// The first time, picks the model for the Mac's language and starts its download.
    private func prepare() {
        guard choice == nil else { return }
        try? choose(SpeechCatalog.recommended(for: SpeechCatalog.language).id)
    }

    private func choose(_ id: String) throws {
        guard id == SpeechCatalog.apple || SpeechCatalog.models.contains(where: { $0.id == id }) else {
            throw HelperRefusal("unknown speech model")
        }
        choice = id
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        try JSONSerialization.data(withJSONObject: ["model": id]).write(to: choiceFile, options: .atomic)
        if let model = SpeechCatalog.models.first(where: { $0.id == id }), !installed(model) { download(model) }
        changed()
    }

    private func remove(_ id: String) throws {
        guard let model = SpeechCatalog.models.first(where: { $0.id == id }) else { throw HelperRefusal("unknown speech model") }
        downloads[id]?.cancel()
        try? FileManager.default.removeItem(at: path(model))
        failed[id] = nil
        changed()
    }

    private func download(_ model: SpeechModel) {
        guard downloads[model.id] == nil, !context.agent else { return }
        failed[model.id] = nil
        try? FileManager.default.createDirectory(at: models, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let made = Download(model: model, to: path(model), progress: { [weak self] in self?.changed() }) { [weak self] error in
            guard let self else { return }
            self.downloads[model.id] = nil
            if let error { self.failed[model.id] = error }
            for done in self.waiting.removeValue(forKey: model.id) ?? [] {
                done.resume(returning: self.installed(model) ? self.path(model) : nil)
            }
            self.changed()
        }
        downloads[model.id] = made
        made.start()
    }

    func state() -> [String: Any] {
        let language = SpeechCatalog.language
        let recommended = SpeechCatalog.recommended(for: language).id
        let shown = SpeechCatalog.models.filter { $0.speaks(language) }
        return [
            "language": Locale.current.localizedString(forLanguageCode: language) ?? language,
            "choice": choice ?? recommended,
            "models": shown.map { model -> [String: Any] in
                let download = downloads[model.id]
                let status = download != nil ? "downloading" : installed(model) ? "ready" : failed[model.id] != nil ? "failed" : "none"
                return ["id": model.id, "name": model.name, "about": model.about, "bytes": model.bytes,
                        "recommended": model.id == recommended, "status": status,
                        "progress": download?.progress ?? 0, "error": failed[model.id] ?? ""]
            },
        ]
    }

    private func changed() { context.send("speech", state()) }
}

/// One model file coming down: into a `.part` file beside its place, checked against its SHA-256, then moved into
/// place. Progress and the end are reported on the main thread.
private final class Download: NSObject, URLSessionDownloadDelegate {
    private let model: SpeechModel
    private let to: URL
    private let onProgress: () -> Void
    private let onEnd: (String?) -> Void
    private var session: URLSession?
    private var lastStep = -1
    private(set) var progress = 0.0

    init(model: SpeechModel, to: URL, progress: @escaping () -> Void, end: @escaping (String?) -> Void) {
        self.model = model
        self.to = to
        onProgress = progress
        onEnd = end
    }

    func start() {
        let made = URLSession(configuration: .default, delegate: self, delegateQueue: nil)
        session = made
        made.downloadTask(with: model.url).resume()
    }

    func cancel() { session?.invalidateAndCancel() }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData _: Int64,
                    totalBytesWritten written: Int64, totalBytesExpectedToWrite _: Int64) {
        let fraction = min(1, Double(written) / Double(model.bytes))
        // One event a percent is enough for a progress bar.
        let step = Int(fraction * 100)
        DispatchQueue.main.async {
            self.progress = fraction
            if step != self.lastStep { self.lastStep = step; self.onProgress() }
        }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        // `location` is gone once this returns: check it and move it now.
        let outcome: String?
        if let status = (downloadTask.response as? HTTPURLResponse)?.statusCode, status != 200 {
            outcome = "The download failed (\(status))."
        } else if Self.sha256(location) != model.sha256 {
            outcome = "The download was damaged. Try again."
        } else {
            do {
                try? FileManager.default.removeItem(at: to)
                try FileManager.default.moveItem(at: location, to: to)
                outcome = nil
            } catch {
                outcome = "The model couldn't be saved: \(error.localizedDescription)"
            }
        }
        finish(outcome)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let error else { return }
        let cancelled = (error as NSError).code == NSURLErrorCancelled
        finish(cancelled ? nil : "The download stopped: \(error.localizedDescription)")
    }

    private var ended = false

    private func finish(_ outcome: String?) {
        session?.finishTasksAndInvalidate()
        DispatchQueue.main.async {
            guard !self.ended else { return }
            self.ended = true
            self.onEnd(outcome)
        }
    }

    /// The file's SHA-256, read a few megabytes at a time.
    private static func sha256(_ url: URL) -> String {
        guard let handle = try? FileHandle(forReadingFrom: url) else { return "" }
        defer { try? handle.close() }
        var hash = SHA256()
        while let chunk = try? handle.read(upToCount: 8 << 20), !chunk.isEmpty { hash.update(data: chunk) }
        return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }
}
