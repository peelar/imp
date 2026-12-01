// What the Mac app adds to the shell (desktop/preload/preload.ts puts it on `window.imp`): the host address it keeps (its main
// process passes the shell's API on to that host, with the session it keeps with Imp's cloud), the ChatGPT sign-in sheet, the updater, the person's Mac (meetings, dictation and
// shared folders, which the Swift helper does), and opening links in the default browser. On the web there is none,
// and the shell does without: a browser has its own cookie, its own dictation, and no Mac to reach into.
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

/** What dictation heard so far: the settled words, and the ones it is still unsure of. */
type Heard = {
  readonly final: string;
  readonly interim: string;
  /** "listening", "ended" or "failed". */
  readonly state: string;
  readonly error: string;
};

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
  /** Dictation on this Mac, with Apple's recognizer: starts, and streams what it hears until `stopDictation`. */
  readonly startDictation: () => Promise<{ ok: boolean; error: string }>;
  readonly stopDictation: (abort: boolean) => Promise<void>;
  readonly onHeard: (listener: (heard: Heard) => void) => () => void;
  /** The folders the person shared from this Mac, and a request from the imp done in them. */
  readonly macFolders: () => Promise<readonly { name: string; path: string }[]>;
  readonly chooseMacFolder: () => Promise<
    readonly { name: string; path: string }[]
  >;
  readonly removeMacFolder: (
    path: string
  ) => Promise<readonly { name: string; path: string }[]>;
  readonly macDo: (
    request: Json
  ) => Promise<{ ok: boolean; error: string; value: Json }>;
  /** Puts the commands on the screen in the menu bar (desktop/main/menu.ts); one chosen there comes back by its chord. */
  readonly setCommands: (
    commands: readonly { chord: string; label: string }[]
  ) => void;
  readonly onCommand: (listener: (chord: string) => void) => () => void;
  /** Shows a count on the Dock icon; 0 clears it. */
  readonly badge: (count: number) => void;
  /** Quits the app. */
  readonly quit: () => void;
};

declare global {
  /** Only the Mac app's preload (desktop/preload/preload.ts) puts `imp` on the page, and it is a Native. */
  var imp: Native | undefined;
}

export const native = globalThis.imp;
