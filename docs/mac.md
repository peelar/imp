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

The Mac app (`client/desktop/`) is [Electron](https://www.electronjs.org) around the same renderer the host serves on the web, so the two show the same screens. Its main process (`main/`) serves that renderer from `app://imp`, passes the page's `/api/` requests to the host with the Mac's session with Imp's cloud, and keeps the window, the menu bar, the shared folders, the ChatGPT sign-in window and the updater's files. The page reaches it only through `window.imp`, on one IPC channel whose every call is checked (`main/calls.ts`). What only macOS can do, recording a meeting with the other side's sound, noticing a call, and dictating with Apple's recognizer on the Mac, is in its Swift helper (`native/`), which the main process starts and speaks to in JSON lines ([Architecture](architecture.md#the-client)).
