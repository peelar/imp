// The Mac app's main process: one window that shows the shell from `app://imp` (serve.ts), the host it was given, the
// Swift helper for meetings and dictation, shared folders, the ChatGPT sign-in window, the updater's files, the Dock's
// badge, and the menu a Mac app has. The page reaches all of it through `window.imp` (preload.ts), on one IPC channel
// that answers only the app's own page, by the calls calls.ts lists.
//
// The host is given, not assumed (`host()`): IMP_HOST when set (the walkthrough, and later a host this app starts in
// a process of its own, which then hands its loopback address here), else the one the person saved or the installer
// wrote. Nothing else in the app knows where the host runs.
import path from "node:path";
import type { Json } from "../../../sdk/app.ts";
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeTheme,
  type IpcMainInvokeEvent,
} from "electron";
import { shellCalls } from "./calls.ts";
import { Helper } from "./helper.ts";
import { openLink, report } from "./links.ts";
import {
  closeStorage,
  rendererDir,
  savedHost,
  useStorage,
  withoutTrailingSlashes,
} from "./places.ts";
import { ORIGIN, registerScheme, serveApp } from "./serve.ts";
import { watchUpdates } from "./update.ts";

const agent = process.env.IMP_AGENT === "1";
const given = withoutTrailingSlashes(process.env.IMP_HOST ?? "");

registerScheme();

useStorage(process.env.IMP_DATA ?? "");

let address = "";
const host = () => given || address;
const helper = new Helper();
let window: BrowserWindow | undefined;

const CALLS = shellCalls({
  host,
  rememberHost: (next) => {
    address = next;
  },
  helper,
  window: () => window,
});

const isCall = (name: string): name is keyof typeof CALLS =>
  Object.hasOwn(CALLS, name);

/** Answers only the app's own page, in its top frame: never an app's frame, never a page it navigated to. */
const fromShell = (event: IpcMainInvokeEvent) =>
  event.senderFrame !== null &&
  event.senderFrame === event.sender.mainFrame &&
  event.senderFrame.url.startsWith(`${ORIGIN}/`);

ipcMain.handle(
  "imp",
  async (event, name: string, ...args: readonly unknown[]) => {
    if (!fromShell(event) || !isCall(name)) {
      throw new Error("Imp does not answer that.");
    }

    return await CALLS[name](args);
  }
);

const send = (event: string, value: Json) => {
  window?.webContents.send(`imp:${event}`, value);
};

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
    openLink(url).catch(report);

    return { action: "deny" };
  });
  made.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) {
      event.preventDefault();
      openLink(url).catch(report);
    }
  });
  made.on("closed", () => {
    window = undefined;
  });
  made.loadURL(`${ORIGIN}/`).catch(report);
}

/** Only what the shell uses: notifications, writing to the clipboard, and the full screen. */
const ALLOWED = new Set([
  "notifications",
  "clipboard-sanitized-write",
  "fullscreen",
]);

async function start() {
  await app.whenReady();
  await closeStorage();
  address = await savedHost();
  serveApp(rendererDir(), host);
  // Dictation and meetings open the microphone in the helper, under the app's own permission.
  app.on("web-contents-created", (_, contents) => {
    contents.session.setPermissionRequestHandler(
      (_request, permission, done) => {
        done(ALLOWED.has(permission));
      }
    );
  });
  helper.on("meeting", (value) => {
    send("meeting", value);
  });
  helper.on("heard", (value) => {
    send("heard", value);
  });
  menu();
  open();
  // Neither holds the window back: the helper and the updater's folder come up beside it.
  await Promise.all([
    helper.start(path.join(app.getPath("userData"), "helper"), agent),
    watchUpdates((version) => {
      send("update", version);
    }),
  ]);
}

app.setName("Imp");

start().catch((cause: unknown) => {
  report(cause);
  app.exit(1);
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
