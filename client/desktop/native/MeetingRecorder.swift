// Recording a meeting: the person's microphone and everything the Mac plays (the other side of the call) as two tracks,
// each an AAC file in the meeting's folder, so the transcript can say who spoke. The microphone is an AVAudioEngine
// input; the Mac's sound is a Core Audio process tap of every process but Imp, on a private aggregate device, which
// needs no display and asks for macOS's "System Audio Recording" permission the first time (NSAudioCaptureUsageDescription,
// from the `device.system-audio-recording` grant). macOS says nothing when that permission is refused: the tap records
// silence. Split from Meetings.swift, which owns the meeting; this file only records.
import AVFoundation
import CoreAudio
import Foundation

@available(macOS 14.2, *)
final class MeetingRecorder {
    static let micName = "microphone.m4a", systemName = "system.m4a"
    let folder: URL
    private let engine = AVAudioEngine()
    private var mic: AVAudioFile?
    private let system = SystemAudioTap()

    init(folder: URL) { self.folder = folder }

    /// Starts both tracks. The microphone must open; the Mac's sound is recorded where macOS allows it, and a meeting
    /// with only the person's side is still worth keeping, so a tap that fails is said in `systemError` and not thrown.
    func start() throws -> String? {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw MeetingError("No microphone could be opened.") }
        let file = try AVAudioFile(forWriting: folder.appendingPathComponent(Self.micName), settings: aac(format),
                                   commonFormat: .pcmFormatFloat32, interleaved: format.isInterleaved)
        mic = file
        input.installTap(onBus: 0, bufferSize: 4096, format: format) { buffer, _ in try? file.write(from: buffer) }
        try engine.start()
        do {
            try system.start(folder.appendingPathComponent(Self.systemName))
            return nil
        } catch {
            return "\(error)"
        }
    }

    /// Stops both tracks and closes their files.
    func stop() {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        mic = nil
        system.stop()
    }

    /// The tracks that were written, by who speaks on each.
    var tracks: [(speaker: String, url: URL)] {
        [("You", Self.micName), ("Them", Self.systemName)].compactMap { speaker, name in
            let url = folder.appendingPathComponent(name)
            return FileManager.default.fileExists(atPath: url.path) ? (speaker, url) : nil
        }
    }
}

/// AAC at the buffers' own rate and channels: a recording hour is tens of megabytes, not the gigabyte raw PCM takes.
func aac(_ format: AVAudioFormat) -> [String: Any] {
    [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: format.sampleRate, AVNumberOfChannelsKey: min(format.channelCount, 2)]
}

struct MeetingError: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

/// Every process's sound but this one's, through a Core Audio process tap.
@available(macOS 14.2, *)
final class SystemAudioTap {
    private var tap = AudioObjectID(kAudioObjectUnknown), device = AudioObjectID(kAudioObjectUnknown)
    private var proc: AudioDeviceIOProcID?
    private var file: AVAudioFile?
    private let queue = DispatchQueue(label: "imp.meetings.system-audio")

    func start(_ url: URL) throws {
        let description = CATapDescription(stereoGlobalTapButExcludeProcesses: ownProcess().map { [$0] } ?? [])
        description.uuid = UUID()
        description.muteBehavior = .unmuted
        description.isPrivate = true
        try check(AudioHardwareCreateProcessTap(description, &tap), "create the system audio tap")
        let output = try defaultOutputUID()
        let settings: [String: Any] = [
            kAudioAggregateDeviceNameKey: "Imp meeting",
            kAudioAggregateDeviceUIDKey: UUID().uuidString,
            kAudioAggregateDeviceMainSubDeviceKey: output,
            kAudioAggregateDeviceIsPrivateKey: true,
            kAudioAggregateDeviceIsStackedKey: false,
            kAudioAggregateDeviceTapAutoStartKey: true,
            kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: output]],
            kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: description.uuid.uuidString]],
        ]
        try check(AudioHardwareCreateAggregateDevice(settings as CFDictionary, &device), "create the aggregate device")
        var stream = AudioStreamBasicDescription(), size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
        var where_ = AudioObjectPropertyAddress(mSelector: kAudioTapPropertyFormat, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        try check(AudioObjectGetPropertyData(tap, &where_, 0, nil, &size, &stream), "read the tap's format")
        guard let format = AVAudioFormat(streamDescription: &stream) else { throw MeetingError("The tap's audio format is not one AVFoundation reads.") }
        let file = try AVAudioFile(forWriting: url, settings: aac(format), commonFormat: .pcmFormatFloat32, interleaved: format.isInterleaved)
        self.file = file
        try check(AudioDeviceCreateIOProcIDWithBlock(&proc, device, queue) { _, input, _, _, _ in
            guard let buffer = AVAudioPCMBuffer(pcmFormat: format, bufferListNoCopy: input, deallocator: nil) else { return }
            try? file.write(from: buffer)
        }, "listen to the aggregate device")
        try check(AudioDeviceStart(device, proc), "start the aggregate device")
    }

    func stop() {
        if device != kAudioObjectUnknown {
            if let proc {
                AudioDeviceStop(device, proc)
                AudioDeviceDestroyIOProcID(device, proc)
            }
            AudioHardwareDestroyAggregateDevice(device)
        }
        if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
        // The IO block may be writing its last buffer: the file closes once the queue has run it.
        queue.sync { file = nil }
        proc = nil
        device = AudioObjectID(kAudioObjectUnknown)
        tap = AudioObjectID(kAudioObjectUnknown)
    }

    private func check(_ status: OSStatus, _ what: String) throws {
        guard status == noErr else { throw MeetingError("Couldn't \(what) (\(status)).") }
    }

    private func ownProcess() -> AudioObjectID? {
        // The app that started this helper: its sound is Imp's own, not the call's.
        var pid = getppid(), process = AudioObjectID(kAudioObjectUnknown)
        var size = UInt32(MemoryLayout<AudioObjectID>.size)
        var where_ = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyTranslatePIDToProcessObject, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        let status = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &where_, UInt32(MemoryLayout<pid_t>.size), &pid, &size, &process)
        return status == noErr && process != kAudioObjectUnknown ? process : nil
    }

    private func defaultOutputUID() throws -> String {
        var device = AudioObjectID(kAudioObjectUnknown), size = UInt32(MemoryLayout<AudioObjectID>.size)
        var where_ = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultSystemOutputDevice, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        try check(AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &where_, 0, nil, &size, &device), "find the output device")
        var uid: Unmanaged<CFString>?
        size = UInt32(MemoryLayout<CFString?>.size)
        where_.mSelector = kAudioDevicePropertyDeviceUID
        try check(AudioObjectGetPropertyData(device, &where_, 0, nil, &size, &uid), "read the output device's id")
        guard let uid else { throw MeetingError("The output device has no id.") }
        return uid.takeRetainedValue() as String
    }
}
