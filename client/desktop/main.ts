// The Mac app's main process: one window that shows the shell from `app://imp` (serve.ts), the host it was given, the
// Swift helper for meetings and dictation, shared folders, the ChatGPT sign-in window, the updater's files, the Dock's
// badge, and the menu a Mac app has. The page reaches all of it through `window.imp` (preload.ts), on one IPC channel
// that answers only the app's own page.
//
// The host is given, not assumed (`host()`): IMP_HOST when set (the walkthrough, and later a host this app starts in
// a process of its own, which then hands its loopback address here), else the one the person saved or the installer
// wrote. Nothing else in the app knows where the host runs.
import path from "node:path";
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, shell, type IpcMainInvokeEvent } from "electron";
import { chatgptSignIn } from "./chatgpt.ts";
import { cloudPoll, cloudSignIn, forgetSession } from "./cloud.ts";
import { Helper } from "./helper.ts";
import { chooseFolder, folders, macDo, removeFolder, type Request } from "./mac-folders.ts";
import { rendererDir, saveHost, savedHost, useStorage } from "./places.ts";
import { ORIGIN, registerScheme, serveApp } from "./serve.ts";
import { askRestart, readyVersion, watchUpdates } from "./update.ts";

const agent = process.env["IMP_AGENT"] === "1";
const given = process.env["IMP_HOST"]?.replace(/\/+$/, "") ?? "";

registerScheme();
useStorage(process.env["IMP_DATA"] ?? "");

let address = "";
const host = () => given || address;
const helper = new Helper();
let window: BrowserWindow | undefined;

const NO_MEETING = {
  available: false,
  phase: "idle",
  app: "",
  title: "",
  error: "",
  note: "",
  transcript: "",
  id: "",
  startedAt: 0,
  endedAt: 0,
};

const send = (event: string, value: unknown) => {
  window?.webContents.send(`imp:${event}`, value);
};

const isText = (value: unknown): value is string => typeof value === "string";

/** What the page may ask for, by name. Each checks its arguments: they come from a page, which is outside. */
const CALLS: Record<string, (...args: unknown[]) => unknown> = {
  host: () => host(),
  setHost: (next) => {
    if (!isText(next)) {
      throw new Error("That is not a web address.");
    }

    saveHost(next);
    address = savedHost();
    forgetSession();
  },
  cloudSignIn: async () => await cloudSignIn(host()),
  cloudPoll: async () => await cloudPoll(host()),
  chatgptSignIn: async (url) => (isText(url) ? await chatgptSignIn(window, url) : { address: "", open: false }),
  openLink: async (url) => {
    if (isText(url) && /^https?:\/\//.test(url)) {
      await shell.openExternal(url);
    }
  },
  update: () => readyVersion(),
  restart: () => {
    askRestart();
    app.quit();
  },
  meeting: async () => (helper.available ? await helper.ask("meeting.state") : NO_MEETING),
  meetingDo: async (op, value) =>
    helper.available && isText(op) && /^[a-z]+$/.test(op)
      ? await helper.ask(`meeting.${op}`, { on: value === "on", title: isText(value) ? value : "" })
      : NO_MEETING,
  startDictation: async () =>
    helper.available ? await helper.ask("dictation.start") : { ok: false, error: "service-not-allowed" },
  stopDictation: async (abort) => {
    if (helper.available) {
      await helper.ask(abort === true ? "dictation.abort" : "dictation.stop");
    }
  },
  macFolders: () => folders(),
  chooseMacFolder: async () => await chooseFolder(window),
  removeMacFolder: (at) => (isText(at) ? removeFolder(at) : folders()),
  macDo: async (request) => {
    const field = (name: string) => {
      const value: unknown = typeof request === "object" && request !== null ? Reflect.get(request, name) : undefined;

      return isText(value) ? value : "";
    };
    const asked: Request = { op: field("op"), path: field("path"), to: field("to"), text: field("text") };

    try {
      return { ok: true, error: "", value: await macDo(asked) };
    } catch (cause) {
      return { ok: false, error: cause instanceof Error ? cause.message : String(cause), value: null };
    }
  },
  badge: (count) => {
    app.setBadgeCount(typeof count === "number" && count > 0 ? Math.floor(count) : 0);
  },
  quit: () => {
    app.quit();
  },
};

/** Answers only the app's own page, in its top frame: never an app's frame, never a page it navigated to. */
const fromShell = (event: IpcMainInvokeEvent) =>
  event.senderFrame !== null && event.senderFrame === event.sender.mainFrame && event.senderFrame.url.startsWith(`${ORIGIN}/`);

ipcMain.handle("imp", async (event, name: unknown, ...args: unknown[]) => {
  const run = isText(name) && Object.hasOwn(CALLS, name) ? CALLS[name] : undefined;

  if (!fromShell(event) || !run) {
    throw new Error("Imp does not answer that.");
  }

  return await run(...args);
});

function menu() {
  const template: Electron.MenuItemConstructorOptions[] = [
    { role: "appMenu" },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" as const }]),
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function open() {
  const made = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 380,
    minHeight: 560,
    title: "Imp",
    show: false,
    // The page draws the bars; the traffic lights sit in the sidebar's (shell.css, `--measure-traffic-lights`).
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 20 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0d0d0d" : "#ffffff",
    webPreferences: {
      preload: path.join(import.meta.dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  window = made;
  made.once("ready-to-show", () => {
    made.show();
  });
  // A link the page opens goes to the browser; the page itself never leaves the app.
  made.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) {
      void shell.openExternal(url);
    }

    return { action: "deny" };
  });
  made.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) {
        void shell.openExternal(url);
      }
    }
  });
  made.on("closed", () => {
    window = undefined;
  });
  void made.loadURL(`${ORIGIN}/`);
}

app.setName("Imp");

void app.whenReady().then(() => {
  address = savedHost();
  serveApp(rendererDir(), host);
  // Only what the shell uses: notifications, writing to the clipboard, and the full screen. Dictation and meetings
  // open the microphone in the helper, under the app's own permission.
  const allowed = new Set(["notifications", "clipboard-sanitized-write", "fullscreen"]);

  app.on("web-contents-created", (_, contents) => {
    contents.session.setPermissionRequestHandler((_, permission, done) => {
      done(allowed.has(permission));
    });
  });
  helper.start(path.join(app.getPath("userData"), "helper"), agent);
  helper.on("meeting", (value) => {
    send("meeting", value);
  });
  helper.on("heard", (value) => {
    send("heard", value);
  });
  watchUpdates((version) => {
    send("update", version);
  });
  menu();
  open();
});

app.on("activate", () => {
  if (!window) {
    open();
  }
});

// A Mac app stays open with no window; the Dock opens it again.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("will-quit", () => {
  helper.stop();
});
