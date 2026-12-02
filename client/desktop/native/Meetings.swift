// Meetings in the Mac app, which the shell reaches through the helper (main.swift: `meeting.state` and
// `meeting.<op>`, client/desktop/main/helper.ts). It notices a call (CallDetector.swift), records
// it on this Mac when the person says so (MeetingRecorder.swift), and transcribes it on this Mac when they stop
// (MeetingTranscriber.swift). The audio is deleted once the transcript is written; the transcript waits here until the
// shell has handed it to the host, which gives it to the imp in a thread of its own, then `forget` drops it.
//
// The phases: idle; offered (a call is on and the person has not answered); recording; transcribing; done (a
// transcript to hand over); failed. Every change sends the helper's `meeting` event with the new state.
//
// Under the agent no microphone or tap opens: recording only keeps time, and its transcript is a fixed one, so a drive
// (the walkthrough) can reach every screen.
import Foundation

final class Meetings {
    private let context: HelperContext
    private let speech: SpeechModels
    private var phase = "idle", app = "", title = "", error = "", transcript = "", note = ""
    private var startedAt = 0.0, endedAt = 0.0, meetingID = ""
    private var declined = ""
    private var watching = false, timer: Timer?
    private var detector: AnyObject?
    private var recorder: AnyObject?

    init(context: HelperContext, speech: SpeechModels) {
        self.context = context
        self.speech = speech
    }

    /// Does `op` (watch, start, stop, dismiss or forget; state only reads), and answers the state after it.
    func handle(_ op: String, _ request: [String: Any]) throws -> [String: Any] {
        switch op {
        case "state": break
        case "watch": watch(request["on"] as? Bool == true)
        case "start": start(request["title"] as? String ?? "")
        case "stop": stop()
        case "dismiss":
            if phase == "offered" { declined = meetingID; phase = "idle"; changed() }
        case "forget":
            if phase == "done" || phase == "failed" { reset() }
        default: throw HelperRefusal("unknown meetings request")
        }
        return state()
    }

    func destroy() {
        timer?.invalidate()
        if #available(macOS 14.2, *) { (recorder as? MeetingRecorder)?.stop() }
    }

    private func state() -> [String: Any] {
        var available = context.agent
        if #available(macOS 14.2, *) { available = true }
        return ["available": available, "phase": phase, "app": app, "title": title, "error": error, "note": note,
                "transcript": transcript, "id": meetingID, "startedAt": startedAt, "endedAt": endedAt]
    }

    private func changed() { context.send("meeting", state()) }

    private func reset() {
        phase = "idle"; app = ""; title = ""; error = ""; transcript = ""; note = ""; startedAt = 0; endedAt = 0
        changed()
    }

    // MARK: noticing a call

    private func watch(_ on: Bool) {
        guard on != watching else { return }
        watching = on
        timer?.invalidate(); timer = nil
        guard on, !context.agent else { return }
        if #available(macOS 14.2, *) {
            let detector = CallDetector()
            self.detector = detector
            timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
                let using = CallDetector.appsOnMicrophone()
                guard let self, detector.observe(using) else { return }
                self.callChanged(detector.call)
            }
        }
    }

    private func callChanged(_ call: DetectedCall?) {
        if let call, phase == "idle", call.id != declined {
            phase = "offered"; app = call.app; meetingID = call.id
            changed()
        } else if call == nil, phase == "offered" {
            phase = "idle"; app = ""
            changed()
        } else if call == nil, phase == "recording" {
            // The call app left the microphone: say so, but never stop on the person's behalf.
            note = "\(app) left the call."
            changed()
        }
    }

    // MARK: recording

    private func start(_ named: String) {
        guard phase == "idle" || phase == "offered" || phase == "done" || phase == "failed" else { return }
        let now = Date().timeIntervalSince1970 * 1000
        if meetingID.isEmpty || phase != "offered" { meetingID = "meeting-\(Int(now))" }
        title = named.isEmpty ? (app.isEmpty ? "Meeting" : "\(app) call") : named
        startedAt = now
        error = ""; transcript = ""; note = ""; endedAt = 0
        declined = meetingID
        if !context.agent {
            guard #available(macOS 14.2, *) else { return fail("Recording a meeting needs macOS 14.2 or later.") }
            let made = MeetingRecorder(folder: context.data.appendingPathComponent("meetings/\(meetingID)", isDirectory: true))
            do {
                if let tapError = try made.start() { note = "Only your side is recorded: \(tapError)" }
                recorder = made
            } catch {
                return fail("\(error)")
            }
        }
        phase = "recording"
        changed()
    }

    private func stop() {
        guard phase == "recording" else { return }
        endedAt = Date().timeIntervalSince1970 * 1000
        phase = "transcribing"; note = ""
        changed()
        if context.agent {
            return finished(.success("[00:00] You: Thanks for joining. Let's go over the launch.\n[00:04] Them: I'll send the release notes by Friday."))
        }
        guard #available(macOS 14.2, *), let made = recorder as? MeetingRecorder else { return fail("The recording was lost.") }
        made.stop()
        recorder = nil
        let tracks = made.tracks, folder = made.folder, model = speech.chosen
        if let model, speech.downloading(model) {
            note = "Downloading \(model.name) first."
            changed()
        }
        Task {
            let outcome: Result<String, Error>
            do {
                var file: URL?
                if let model { file = await self.speech.ready(model) }
                await MainActor.run { if !self.note.isEmpty { self.note = ""; self.changed() } }
                outcome = .success(MeetingTranscriber.lines(try await MeetingTranscriber.transcribe(tracks, model: file, locale: .current)))
            } catch {
                outcome = .failure(error)
            }
            // The audio goes once its words are out of it; a failed transcription keeps it to try again later.
            if case .success = outcome { try? FileManager.default.removeItem(at: folder) }
            await MainActor.run { self.finished(outcome) }
        }
    }

    private func finished(_ outcome: Result<String, Error>) {
        switch outcome {
        case .success(let text) where text.isEmpty: fail("Nothing was said that the recognizer could hear.")
        case .success(let text): transcript = text; phase = "done"; changed()
        case .failure(let why): fail("\(why)")
        }
    }

    private func fail(_ why: String) {
        phase = "failed"; error = why
        changed()
    }
}

