// What the Mac app adds to the shell (desktop/preload/preload.ts puts it on `window.imp`): the host address it keeps
// (its main process passes the shell's API on to that host, with the session it keeps with Imp's cloud), the ChatGPT
// sign-in sheet, the updater, the person's Mac (meetings, speech models, dictation, shared folders, screen capture,
// open-at-login), native notifications, window chrome sync (theme, title, fullscreen, progress, pop-outs, Quick Ask),
// and opening links in the default browser. On the web there is none, and the shell does without.
import type { Json } from "../kit/data.tsx";

/** How the meeting on this Mac stands (desktop/native, Meetings.swift). */
export type Meeting = {
  readonly available: boolean;
  /** "idle", "offered", "recording", "transcribing", "done" or "failed". */
  readonly phase: string;
  readonly app: string;
  readonly title: string;
  readonly error: string;
  readonly note: string;
  readonly transcript: string;
  readonly id: string;
  readonly startedAt: number;
  readonly endedAt: number;
};

/** A speech model this Mac can transcribe with (desktop/native, SpeechModels.swift). */
export type SpeechModel = {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly bytes: number;
  readonly recommended: boolean;
  /** "none", "downloading", "ready" or "failed". */
  readonly status: string;
  /** How much of a download is done, 0 to 1. */
  readonly progress: number;
  readonly error: string;
};

/** The speech models for the Mac's language, and the one meetings are transcribed with ("apple" for Apple's). */
export type Speech = {
  readonly language: string;
  readonly choice: string;
  readonly models: readonly SpeechModel[];
};

/** What dictation heard so far: the settled words, and the ones it is still unsure of. */
type Heard = {
  readonly final: string;
  readonly interim: string;
  /** "listening", "ended" or "failed". */
  readonly state: string;
  readonly error: string;
};

/** An image captured from screen or dropped onto the Dock icon. */
export type CapturedImage =
  | {
      readonly ok: true;
      readonly data: string;
      readonly mimeType: string;
      readonly name: string;
    }
  | { readonly ok: false; readonly canceled: boolean };

export type Native = {
  /** The host address the person saved, or the installer wrote; "" for none yet. */
  readonly host: () => Promise<string>;
  readonly setHost: (address: string) => Promise<void>;
  /** Starts signing this Mac in to Imp's cloud at the saved host: the code to show and the page that allows it. */
  readonly cloudSignIn: () => Promise<{
    code: string;
    url: string;
    error: string;
  }>;
  /** Whether the person has allowed it: "waiting", "in" (the session is kept) or "ended", with why. */
  readonly cloudPoll: () => Promise<{ status: string; error: string }>;
  /** Logs this Mac out of Imp's cloud: the cloud ends its session, and the app forgets it. */
  readonly cloudSignOut: () => Promise<void>;
  /** Opens OpenAI's page in a sign-in window; answers the address it came back to ("" when it was closed). */
  readonly chatgptSignIn: (
    url: string
  ) => Promise<{ address: string; open: boolean }>;
  readonly openLink: (url: string) => void;
  /** A release the updater has ready beside the running app; "" for none. */
  readonly update: () => Promise<string>;
  readonly onUpdate: (listener: (version: string) => void) => () => void;
  /** Puts the ready release in place and opens it. */
  readonly restart: () => Promise<void>;
  readonly meeting: () => Promise<Meeting>;
  readonly onMeeting: (listener: (meeting: Meeting) => void) => () => void;
  readonly meetingDo: (op: string, value: string) => Promise<Meeting>;
  readonly speech: () => Promise<Speech>;
  readonly onSpeech: (listener: (speech: Speech) => void) => () => void;
  /** Does `op` (prepare, choose, cancel or remove) for `model`, and answers the state after it. */
  readonly speechDo: (op: string, model: string) => Promise<Speech>;
  /** Dictation on this Mac, with Apple's recognizer: starts, and streams what it hears until `stopDictation`. */
  readonly startDictation: () => Promise<{ ok: boolean; error: string }>;
  readonly stopDictation: (abort: boolean) => Promise<void>;
  readonly onHeard: (listener: (heard: Heard) => void) => () => void;
  /** The folders the person shared from this Mac, and a request from the imp done in them. */
  readonly macFolders: () => Promise<readonly { name: string; path: string }[]>;
  readonly chooseMacFolder: () => Promise<
    readonly { name: string; path: string }[]
  >;
  readonly addMacFolders: (
    paths: readonly string[]
  ) => Promise<readonly { name: string; path: string }[]>;
  readonly removeMacFolder: (
    path: string
  ) => Promise<readonly { name: string; path: string }[]>;
  readonly revealMacFolder: (path: string) => void;
  readonly macDo: (
    request: Json
  ) => Promise<{ ok: boolean; error: string; value: Json }>;
  /** Resolves a dropped File object to its filesystem path inside the sandboxed preload. */
  readonly filePath: (file: File) => string;
  /** Whether Imp opens at macOS login. */
  readonly openAtLogin: () => Promise<boolean>;
  readonly setOpenAtLogin: (on: boolean) => Promise<boolean>;
  /** Prompts Touch ID when available on this Mac. */
  readonly touchId: (
    reason: string
  ) => Promise<{ available: boolean; ok: boolean }>;
  /** Interactive macOS screen-region capture returning a PNG payload. */
  readonly captureScreen: () => Promise<CapturedImage>;
  /** Shows a native macOS notification; clicks come back on `onNoticeClick`. */
  readonly notify: (notice: {
    readonly id: string;
    readonly title: string;
    readonly body: string;
    readonly urgent: boolean;
  }) => void;
  readonly onNoticeClick: (listener: (id: string) => void) => () => void;
  /** Puts the commands on the screen in the menu bar (desktop/main/menu.ts); one chosen there comes back by its chord. */
  readonly setCommands: (
    commands: readonly { chord: string; label: string }[]
  ) => void;
  readonly onCommand: (listener: (chord: string) => void) => () => void;
  /** Whether the window is currently in macOS fullscreen (no traffic lights). */
  readonly onFullscreen: (listener: (full: boolean) => void) => () => void;
  /** Trackpad swipe or menu Back/Forward navigation. */
  readonly onNav: (listener: (dir: "back" | "forward") => void) => () => void;
  /** Deep link (`imp://`) or Tray/Quick-Ask navigation to an in-app route. */
  readonly onNavigate: (listener: (route: string) => void) => () => void;
  /** Mac woke from sleep: reconnect live streams immediately. */
  readonly onResume: (listener: () => void) => () => void;
  /** Image dropped onto the Dock icon. */
  readonly onAttachFile: (
    listener: (image: CapturedImage) => void
  ) => () => void;
  /** Quick-Ask panel shown (focus its field) or submitted a message for the main window. */
  readonly onQuickAskOpen: (listener: () => void) => () => void;
  readonly onQuickAskSend: (listener: (text: string) => void) => () => void;
  /** Syncs Settings → Appearance with Electron's `nativeTheme` and window chrome. */
  readonly setScheme: (scheme: "system" | "light" | "dark") => void;
  /** Updates the window's native title for Mission Control and Window menu. */
  readonly setTitle: (title: string) => void;
  /** Sets the Dock icon progress bar (-1 clears, 0..1 determinate, 2 indeterminate). */
  readonly setProgress: (value: number) => void;
  /** Updates the Tray and Dock menus with the person's installed apps. */
  readonly setApps: (
    apps: readonly { readonly id: string; readonly name: string }[]
  ) => void;
  readonly openQuickAsk: () => void;
  readonly hideQuickAsk: () => void;
  readonly quickAskSend: (text: string) => void;
  readonly quickAskGo: (route: string) => void;
  readonly openWindow: (route: string) => void;
  /** Shows a count on the Dock icon and Menu Bar; 0 clears it. */
  readonly badge: (count: number) => void;
};

declare global {
  /** Only the Mac app's preload (desktop/preload/preload.ts) puts `imp` on the page, and it is a Native. */
  var imp: Native | undefined;
}

export const native = globalThis.imp;
