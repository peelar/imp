// What the Mac app adds to the shell's page: `window.imp`, the Native interface the shell reads (client/src/shell/
// native.ts). Every call goes to the main process on one channel, by name; what changes on its own (a meeting, words
// heard, a ready release) comes back as an event. The page gets no Node, no IPC of its own, and no session.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

const ask = async (name: string, ...args: unknown[]): Promise<unknown> => await ipcRenderer.invoke("imp", name, ...args);

const follow = (event: string) => (listener: (value: unknown) => void) => {
  const heard = (_: IpcRendererEvent, value: unknown) => {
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
  chatgptSignIn: async (url: string) => await ask("chatgptSignIn", url),
  openLink: (url: string) => {
    void ask("openLink", url);
  },
  update: async () => await ask("update"),
  onUpdate: follow("update"),
  restart: async () => await ask("restart"),
  meeting: async () => await ask("meeting"),
  onMeeting: follow("meeting"),
  meetingDo: async (op: string, value: string) => await ask("meetingDo", op, value),
  startDictation: async () => await ask("startDictation"),
  stopDictation: async (abort: boolean) => await ask("stopDictation", abort),
  onHeard: follow("heard"),
  macFolders: async () => await ask("macFolders"),
  chooseMacFolder: async () => await ask("chooseMacFolder"),
  removeMacFolder: async (at: string) => await ask("removeMacFolder", at),
  macDo: async (request: unknown) => await ask("macDo", request),
  badge: (count: number) => {
    void ask("badge", count);
  },
  quit: () => {
    void ask("quit");
  },
});
