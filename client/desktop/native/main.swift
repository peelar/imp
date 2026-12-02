// Imp's helper on the Mac: what the Mac app does that only macOS's own frameworks can, run by the app's main process
// (client/desktop/main/helper.ts) and spoken to in JSON lines over stdin and stdout. A request is
// `{"id":1,"op":"meeting.start","title":""}` and its answer `{"id":1,"ok":true,"value":{…}}` or `{"id":1,"ok":false,
// "error":"…"}`; what changes on its own comes as an event, `{"event":"meeting","value":{…}}`.
//
// It does meetings (Meetings.swift: noticing a call, recording it, transcribing it on this Mac), the speech models they
// are transcribed with (SpeechModels.swift) and dictation (Dictation.swift). It reads and writes nothing of the person's
// but a meeting's audio and the speech models, in its data folder, its first argument. Under the walkthrough (IMP_HELPER_AGENT=1) no microphone or tap opens, so a drive reaches every screen.
import Foundation

struct HelperRefusal: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

/// What the helper's parts share: where it keeps its files, whether an agent drives it, and its way to the app.
final class HelperContext {
    let data: URL
    let agent: Bool
    private let out = FileHandle.standardOutput

    init(data: URL, agent: Bool) {
        self.data = data
        self.agent = agent
    }

    /// Writes one line to the app. Only the main thread writes, so lines never interleave.
    func write(_ message: [String: Any]) {
        guard let json = try? JSONSerialization.data(withJSONObject: message) else { return }
        out.write(json + Data([0x0A]))
    }

    func send(_ event: String, _ value: [String: Any]) { write(["event": event, "value": value]) }
}

let folder = CommandLine.arguments.count > 1
    ? URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
    : FileManager.default.temporaryDirectory.appendingPathComponent("imp-helper", isDirectory: true)
try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])

let context = HelperContext(data: folder, agent: ProcessInfo.processInfo.environment["IMP_HELPER_AGENT"] == "1")
let speech = SpeechModels(context: context)
let meetings = Meetings(context: context, speech: speech)
let dictation = Dictation(context: context)

func answer(_ id: Any, _ result: Result<[String: Any], Error>) {
    switch result {
    case .success(let value): context.write(["id": id, "ok": true, "value": value])
    case .failure(let error): context.write(["id": id, "ok": false, "error": "\(error)"])
    }
}

func handle(_ request: [String: Any]) {
    let id = request["id"] ?? NSNull()
    let op = request["op"] as? String ?? ""
    let (part, verb) = op.contains(".") ? (String(op.split(separator: ".")[0]), String(op.split(separator: ".")[1])) : (op, "")

    switch part {
    case "meeting":
        answer(id, Result { try meetings.handle(verb, request) })
    case "speech":
        answer(id, Result { try speech.handle(verb, request) })
    case "dictation":
        dictation.handle(verb) { answer(id, $0) }
    case "ping":
        answer(id, .success(["agent": context.agent]))
    default:
        answer(id, .failure(HelperRefusal("unknown request \(op)")))
    }
}

// Each line from the app is read off the main thread, and done on it, where the timers and the audio callbacks are.
Thread.detachNewThread {
    while let line = readLine(strippingNewline: true) {
        guard let data = line.data(using: .utf8),
              let request = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { continue }
        DispatchQueue.main.async { handle(request) }
    }
    // The app closed its end: it quit, so the helper goes too.
    DispatchQueue.main.async {
        meetings.destroy()
        dictation.stop(abort: true)
        exit(0)
    }
}

RunLoop.main.run()
