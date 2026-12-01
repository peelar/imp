// Noticing a call: which apps hold the microphone, read from Core Audio's process objects once a second. Only the
// processes' metadata is read (who is running input), never their audio, so noticing records nothing. A call app (Zoom,
// Teams, Slack, FaceTime…) counts after about two seconds on the microphone; a browser, which also opens it for voice
// notes and dictation, only after twenty, as Hex does. A call ends once its app has left the microphone for ten seconds.
// Split from Meetings.swift, which owns the meeting; this file only answers "is a call on?".
import CoreAudio
import Foundation

/// A call some app holds the microphone for: `id` names this call, so an offer the person turned down stays down.
struct DetectedCall: Equatable {
    let id: String
    let app: String
}

@available(macOS 14.2, *)
final class CallDetector {
    /// The apps whose microphone means a call, by their processes' bundle id prefix (helpers included), and whether
    /// each is a browser.
    static let apps: [(prefix: String, name: String, browser: Bool)] = [
        ("us.zoom", "Zoom", false),
        ("com.microsoft.teams", "Microsoft Teams", false),
        ("com.tinyspeck.slackmacgap", "Slack", false),
        ("com.apple.FaceTime", "FaceTime", false),
        ("com.apple.avconferenced", "FaceTime", false),
        ("com.cisco.webex", "Webex", false),
        ("Cisco-Systems.Spark", "Webex", false),
        ("com.hnc.Discord", "Discord", false),
        ("net.whatsapp", "WhatsApp", false),
        ("com.loom.desktop", "Loom", false),
        ("app.tuple.app", "Tuple", false),
        ("ru.keepcoder.Telegram", "Telegram", false),
        ("org.whispersystems.signal-desktop", "Signal", false),
        ("com.around.Around", "Around", false),
        ("com.google.Chrome", "Google Chrome", true),
        ("com.brave.Browser", "Brave", true),
        ("com.microsoft.edgemac", "Microsoft Edge", true),
        ("company.thebrowser", "Arc", true),
        ("company.thebrowser.dia", "Dia", true),
        ("org.mozilla", "Firefox", true),
        ("app.zen-browser.zen", "Zen", true),
        ("com.vivaldi.Vivaldi", "Vivaldi", true),
        ("com.kagi.kagimacOS", "Orion", true),
        ("com.apple.Safari", "Safari", true),
        ("com.apple.WebKit.GPU", "Safari", true),
    ]
    static let appPolls = 2, browserPolls = 20, endPolls = 10

    private var onMic: [String: Int] = [:]
    private var away = 0, count = 0
    private(set) var call: DetectedCall?

    /// The call app a process with this bundle id belongs to, if any.
    static func app(_ bundle: String) -> (name: String, browser: Bool)? {
        apps.first { bundle.hasPrefix($0.prefix) }.map { ($0.name, $0.browser) }
    }

    /// One look at the microphone; true when the call changed. `using` is the call apps on it now.
    func observe(_ using: Set<String>) -> Bool {
        onMic = Dictionary(uniqueKeysWithValues: using.map { ($0, (onMic[$0] ?? 0) + 1) })
        if let call {
            away = using.contains(call.app) ? 0 : away + 1
            guard away >= Self.endPolls else { return false }
            self.call = nil
            return true
        }
        let browsers = Set(Self.apps.filter(\.browser).map(\.name))
        guard let name = onMic.filter({ $0.value >= (browsers.contains($0.key) ? Self.browserPolls : Self.appPolls) }).keys.sorted().first else {
            return false
        }
        count += 1
        away = 0
        call = DetectedCall(id: "call-\(count)", app: name)
        return true
    }

    /// The call apps holding the microphone now, from Core Audio; this process never counts.
    static func appsOnMicrophone() -> Set<String> {
        let own = getpid()
        var names = Set<String>()
        for process in processObjects() where pid(process) != own && runsInput(process) {
            if let app = app(bundleID(process)) { names.insert(app.name) }
        }
        return names
    }

    private static func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    }

    private static func processObjects() -> [AudioObjectID] {
        var where_ = address(kAudioHardwarePropertyProcessObjectList), size: UInt32 = 0
        let system = AudioObjectID(kAudioObjectSystemObject)
        guard AudioObjectGetPropertyDataSize(system, &where_, 0, nil, &size) == noErr, size > 0 else { return [] }
        var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
        guard AudioObjectGetPropertyData(system, &where_, 0, nil, &size, &ids) == noErr else { return [] }
        return ids
    }

    private static func runsInput(_ process: AudioObjectID) -> Bool {
        var where_ = address(kAudioProcessPropertyIsRunningInput), value: UInt32 = 0, size = UInt32(MemoryLayout<UInt32>.size)
        return AudioObjectGetPropertyData(process, &where_, 0, nil, &size, &value) == noErr && value != 0
    }

    private static func pid(_ process: AudioObjectID) -> pid_t {
        var where_ = address(kAudioProcessPropertyPID), value: pid_t = -1, size = UInt32(MemoryLayout<pid_t>.size)
        return AudioObjectGetPropertyData(process, &where_, 0, nil, &size, &value) == noErr ? value : -1
    }

    private static func bundleID(_ process: AudioObjectID) -> String {
        var where_ = address(kAudioProcessPropertyBundleID), size = UInt32(MemoryLayout<CFString?>.size)
        var value: Unmanaged<CFString>?
        guard AudioObjectGetPropertyData(process, &where_, 0, nil, &size, &value) == noErr, let value else { return "" }
        return value.takeRetainedValue() as String
    }
}
