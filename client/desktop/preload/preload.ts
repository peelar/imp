// What the Mac app adds to the shell's page: `window.imp`, the Native interface the shell reads (client/src/app/
// native.ts). Every call goes to the main process on one channel, by name; what changes on its own (a meeting, a speech
// model's download, words heard, a ready release, fullscreen, deep links, wake-from-sleep) comes back as an event. The
// page gets no Node, no IPC of its own, and no session.
import {
  contextBridge,
  ipcRenderer,
  webUtils,
  type IpcRendererEvent,
} from "electron";
import type { Json } from "../../../sdk/app.ts";

// The main process checks each call's arguments and answers JSON (calls.ts); the shell reads it as native.ts says.
const ask = async (name: string, ...args: readonly Json[]): Promise<Json> =>
  // SAFETY: what invoke answers is what the main process's call returned, which is JSON.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ipcRenderer.invoke is typed `any`.
  (await ipcRenderer.invoke("imp", name, ...args)) as Json;

/** Sends a call nobody waits for, and writes to the page's console when the main process refused it. */
const tell = (name: string, ...args: readonly Json[]) => {
  ask(name, ...args).catch((cause: unknown) => {
    console.error(cause);
  });
};

const follow = (event: string) => (listener: (value: Json) => void) => {
  const heard = (_: IpcRendererEvent, value: Json) => {
    listener(value);
  };

  ipcRenderer.on(`imp:${event}`, heard);

  return () => {
    ipcRenderer.off(`imp:${event}`, heard);
  };
};

contextBridge.exposeInMainWorld("imp", {
  host: async () => await ask("host"),
  setHost: async (address: string) => await ask("setHost", address),
  cloudSignIn: async () => await ask("cloudSignIn"),
  cloudPoll: async () => await ask("cloudPoll"),
  cloudSignOut: async () => await ask("cloudSignOut"),
  chatgptSignIn: async (url: string) => await ask("chatgptSignIn", url),
  openLink: (url: string) => {
    tell("openLink", url);
  },
  update: async () => await ask("update"),
  onUpdate: follow("update"),
  restart: async () => await ask("restart"),
  meeting: async () => await ask("meeting"),
  onMeeting: follow("meeting"),
  meetingDo: async (op: string, value: string) =>
    await ask("meetingDo", op, value),
  speech: async () => await ask("speech"),
  onSpeech: follow("speech"),
  speechDo: async (op: string, model: string) =>
    await ask("speechDo", op, model),
  startDictation: async () => await ask("startDictation"),
  stopDictation: async (abort: boolean) => await ask("stopDictation", abort),
  onHeard: follow("heard"),
  macFolders: async () => await ask("macFolders"),
  chooseMacFolder: async () => await ask("chooseMacFolder"),
  addMacFolders: async (paths: readonly string[]) =>
    await ask("addMacFolders", [...paths]),
  removeMacFolder: async (at: string) => await ask("removeMacFolder", at),
  revealMacFolder: (at: string) => {
    tell("revealMacFolder", at);
  },
  macDo: async (request: Json) => await ask("macDo", request),
  filePath: (file: File) => webUtils.getPathForFile(file),
  openAtLogin: async () => await ask("openAtLogin"),
  setOpenAtLogin: async (on: boolean) => await ask("setOpenAtLogin", on),
  touchId: async (reason: string) => await ask("touchId", reason),
  captureScreen: async () => await ask("captureScreen"),
  notify: (notice: {
    readonly id: string;
    readonly title: string;
    readonly body: string;
    readonly urgent: boolean;
  }) => {
    tell("notify", notice);
  },
  onNoticeClick: follow("notice-click"),
  setCommands: (commands: readonly { chord: string; label: string }[]) => {
    tell("setCommands", [...commands]);
  },
  onCommand: follow("command"),
  onFullscreen: follow("fullscreen"),
  onNav: follow("nav"),
  onNavigate: follow("navigate"),
  onResume: follow("resume"),
  onAttachFile: follow("attach-file"),
  onQuickAskOpen: follow("quick-ask-open"),
  onQuickAskSend: follow("quick-ask-send"),
  setScheme: (scheme: "system" | "light" | "dark") => {
    tell("setScheme", scheme);
  },
  setTitle: (title: string) => {
    tell("setTitle", title);
  },
  setProgress: (value: number) => {
    tell("setProgress", value);
  },
  setApps: (apps: readonly { id: string; name: string }[]) => {
    tell("setApps", [...apps]);
  },
  openQuickAsk: () => {
    tell("openQuickAsk");
  },
  hideQuickAsk: () => {
    tell("hideQuickAsk");
  },
  quickAskSend: (text: string) => {
    tell("quickAskSend", text);
  },
  quickAskGo: (route: string) => {
    tell("quickAskGo", route);
  },
  openWindow: (route: string) => {
    tell("openWindow", route);
  },
  badge: (count: number) => {
    tell("badge", count);
  },
});
