# Your Mac

The imp can work on files on your Mac, in folders you share with it from the Mac app. It works there only when a task is about something in them, and does everything else on its own computer.

## What the imp can do there

| Tool | What it does |
| --- | --- |
| `list_on_mac` | Lists a folder: each item's name, and a file's size and when it changed. |
| `read_on_mac` | Reads a text file. |
| `write_on_mac` | Writes a new text file. |
| `move_on_mac` | Moves or renames a file or folder. |
| `make_folder_on_mac` | Makes a folder. |
| `trash_on_mac` | Moves a file or folder to the Mac's Trash. |

Nothing you had is lost: deleting puts the item in the Trash, where you can put it back, and writing or moving never replaces an item that is already there. A file the imp reads is sent to the model, as a message is.

## How a request reaches the Mac

The host never reaches into your Mac. The Mac app tells the host which folders you shared (`macFolders`), and reads the imp's requests on the account stream it already keeps open. It does each one and answers it (`macAnswer`). A request the Mac does not answer within 30 seconds fails, and the imp tells you the Imp app needs to be open on your Mac. The host refuses any path outside the shared folders before it asks, and the Mac app's main process checks every path again itself, once links are followed (`client/desktop/main/mac-folders.ts`). The page passes each request on and never touches the files.

The host keeps the shared folders in memory only (`host/src/mac/`). The Mac app reports them again whenever the account stream's list differs from its own, so a host that restarted hears them as soon as the app reconnects. A self-hosted host and Imp's cloud work the same way.

## The Mac app

The Mac app (`client/desktop/`) is [Electron](https://www.electronjs.org) around the same renderer the host serves on the web, so the two show the same screens, with Mac-native integration built around it:

- **Menu Bar & Dock.** An Imp icon in the menu bar shows waiting items, active meeting recordings with a live elapsed timer, call offers, installed apps, Quick Ask and New Chat. Right-clicking the Dock icon offers the same quick jumps. Closing the main window (`⌘W`) hides it rather than disconnecting, so notifications, the Dock badge, shared folders and call detection stay active while Imp runs.
- **Quick Ask (`⌥Space`).** A floating panel summonable from anywhere on your Mac to send a message to your imp or jump straight to an installed app.
- **Native windowing & chrome.** Window position and size are remembered across launches, the title bar and traffic lights adapt cleanly to fullscreen and Settings → Appearance (`nativeTheme`), two-finger trackpad swipes and `⌘[` / `⌘]` move back and forward, apps and the imp's computer can pop out into windows of their own, and right-clicking shows native macOS spellcheck suggestions, Look Up and link actions.
- **Your Mac & capture.** Folders can be dragged straight from Finder onto Settings → Your Mac, revealed in Finder, or chosen from macOS's panel. Open at login lives there too. The composer adds one-click interactive screen-region capture, and images dropped onto the Dock icon attach straight to chat. `imp://` links deep-link into apps and screens.
- **Cloud computer inline.** The main process attaches the Mac's cloud session header directly to the computer screen frame and its WebSocket (`serve.ts`), so Imp's cloud computer renders inline in the Computer tab and above the composer without leaving the app.
- **Transcription.** Meetings are transcribed on the Mac with an open speech model Imp downloads once: Parakeet English for English, Parakeet v3 for the 25 European languages it knows, and Whisper Turbo (large-v3-turbo) for any other language. Imp picks the one for the Mac's language and starts downloading it as soon as the Mac app is set up; Settings → Your Mac → Transcription shows the download and lets the person pick another, remove one, or use Apple's built-in recognizer instead. The models run in the Swift helper through [transcribe.cpp](https://github.com/handy-computer/transcribe.cpp) (MIT), on the GPU through Metal on Apple silicon; each file is pinned to one revision on Hugging Face and checked against its SHA-256, and kept in the helper's data folder under `speech/`. A meeting stopped while its model is still downloading waits for it. When there is no model, or it fails, Apple's recognizer transcribes the meeting. Parakeet is NVIDIA's (CC BY 4.0) and Whisper is OpenAI's (MIT).
- **Swift helper (`native/`).** What only macOS can do—noticing a call, recording a meeting with both sides of the audio, transcribing it on-device (with the model chosen under Transcription, or Apple's recognizer), and dictating with Apple's on-device recognizer (`SpeechAnalyzer` on macOS 26+, `SFSpeechRecognizer` on earlier macOS)—runs in `ImpHelper`, which the main process starts, watches, and restarts automatically if it stops unexpectedly. The page reaches the main process only through `window.imp`, on one IPC channel whose every call is checked (`main/calls.ts`, [Architecture](architecture.md#the-client)).
