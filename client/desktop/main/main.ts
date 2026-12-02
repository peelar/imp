// The Mac app's main process: the main window (with saved bounds, hide-on-close so notifications, shared folders, and
// call detection stay alive while Imp sits in the Dock, fullscreen traffic-light sync, trackpad swipe, and native
// context menus), secondary pop-out windows, the floating Quick-Ask panel (⌥Space), the Menu Bar tray & Dock menu,
// native notifications, imp:// deep links, Dock file drops, the Swift helper, and the menu bar.
//
// The host is given, not assumed (`host()`): IMP_HOST when set (the walkthrough, and later a host this app starts in
// a process of its own, which then hands its loopback address here), else the one the person saved or the installer
// wrote. Nothing else in the app knows where the host runs.
import path from "node:path";
import { compile, obj, opt, num, str, bool } from "@earendil-works/pi-schema";
import type { Json } from "../../../sdk/app.ts";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  powerMonitor,
  shell,
  type IpcMainInvokeEvent,
} from "electron";
import { shellCalls } from "./calls.ts";
import { readDroppedImage } from "./capture.ts";
import { attachContextMenu } from "./context-menu.ts";
import { Helper } from "./helper.ts";
import { openLink, report } from "./links.ts";
import { type Command, setMenu } from "./menu.ts";
import {
  releaseNotifications,
  showNotification,
  syncMeetingPresence,
} from "./notifications.ts";
import {
  closeStorage,
  rendererDir,
  savedHost,
  useStorage,
  withoutTrailingSlashes,
} from "./places.ts";
import { closePopouts, openPopoutWindow, syncPopoutThemes } from "./popout.ts";
import { QuickAskPanel } from "./quick-ask.ts";
import { ORIGIN, registerScheme, serveApp } from "./serve.ts";
import { DesktopTray } from "./tray.ts";
import { readyVersion, watchUpdates } from "./update.ts";
import { loadWindowBounds, trackWindowBounds } from "./window-state.ts";

const agent = process.env.IMP_AGENT === "1";
const given = withoutTrailingSlashes(process.env.IMP_HOST ?? "");

registerScheme();

useStorage(process.env.IMP_DATA ?? "");

if (app.isPackaged && process.platform === "darwin") {
  app.setAsDefaultProtocolClient("imp");
}

let address = "";
let quitting = false;
let window: BrowserWindow | undefined;
let stopUpdates: (() => void) | undefined;
let pendingDeepLink = "";

const host = () => given || address;
const helper = new Helper();
const quickAsk = new QuickAskPanel();

const background = () =>
  nativeTheme.shouldUseDarkColors ? "#0d0d0d" : "#ffffff";

const meetingEventSchema = compile(
  obj(
    {
      available: opt(bool()),
      phase: str(),
      app: opt(str()),
      title: opt(str()),
      id: opt(str()),
      startedAt: opt(num()),
    },
    { open: true }
  )
);

const send = (event: string, value: Json) => {
  if (window && !window.isDestroyed()) {
    window.webContents.send(`imp:${event}`, value);
  }
};

/** Shows and focuses the main window, reopening it if it was closed. */
function revealMain() {
  if (!window || window.isDestroyed()) {
    open().catch(report);

    return;
  }

  if (window.isMinimized()) {
    window.restore();
  }

  window.show();
  app.focus({ steal: true });
  window.focus();
}

const tray = new DesktopTray({
  openMain: revealMain,
  quickAsk: () => {
    quickAsk.toggle();
  },
  newChat: () => {
    revealMain();
    send("command", "Meta+N");
  },
  openApp: (id) => {
    revealMain();
    send("navigate", `/${id}`);
  },
  meetingAction: (op) => {
    helper.ask(`meeting.${op}`, { on: false, title: "" }).catch(report);
  },
  quit: () => {
    quitting = true;
    app.quit();
  },
});

const menuActions = {
  press: (chord: string) => {
    revealMain();
    send("command", chord);
  },
  quickAsk: () => {
    quickAsk.toggle();
  },
  focusMessage: () => {
    revealMain();
    send("command", "Meta+L");
  },
  navigate: (dir: "back" | "forward") => {
    revealMain();
    send("nav", dir);
  },
  newWindow: () => {
    openPopoutWindow("/");
  },
  checkUpdate: () => {
    checkForUpdate().catch(report);
  },
  openLogs: () => {
    shell.openPath(app.getPath("userData")).catch(report);
  },
};

async function checkForUpdate() {
  const version = await readyVersion();

  if (version !== "") {
    revealMain();
    send("update", version);

    return;
  }

  const options = {
    type: "info" as const,
    title: "Imp Updates",
    message: `Imp ${app.getVersion()} is up to date.`,
    detail: "Imp checks for new releases automatically in the background.",
  };

  if (window && !window.isDestroyed()) {
    await dialog.showMessageBox(window, options);
  } else {
    await dialog.showMessageBox(options);
  }
}

function syncAllThemes() {
  const color = background();

  if (window && !window.isDestroyed()) {
    window.setBackgroundColor(color);
  }

  syncPopoutThemes();
  quickAsk.syncTheme();
}

const CALLS = shellCalls({
  agent,
  host,
  rememberHost: (next) => {
    const changed = address !== next;

    address = next;

    // Reload the shell when the host changes so `serve.ts` serves a fresh `frame-src` CSP for the new host.
    if (changed && window && !window.isDestroyed()) {
      window.loadURL(`${ORIGIN}/`).catch(report);
    }
  },
  helper,
  window: () => window,
  showCommands: (commands: readonly Command[]) => {
    setMenu(commands, menuActions);
  },
  setScheme: (scheme) => {
    nativeTheme.themeSource = scheme;
    syncAllThemes();
  },
  setBadge: (count) => {
    const clean = count > 0 ? Math.floor(count) : 0;

    app.setBadgeCount(clean);
    tray.setWaiting(clean);
  },
  setTitle: (title) => {
    if (window && !window.isDestroyed()) {
      window.setTitle(title || "Imp");
    }
  },
  setProgress: (value) => {
    if (window && !window.isDestroyed()) {
      window.setProgressBar(value);
    }
  },
  setApps: (apps) => {
    tray.setApps(apps);
  },
  notify: (notice) => {
    showNotification(notice, (id) => {
      revealMain();
      send("notice-click", id);
    });
  },
  openQuickAsk: () => {
    quickAsk.show();
  },
  hideQuickAsk: () => {
    quickAsk.hide();
  },
  quickAskSend: (text) => {
    quickAsk.hide();
    revealMain();
    send("quick-ask-send", text);
  },
  quickAskGo: (route) => {
    quickAsk.hide();
    revealMain();
    send("navigate", route);
  },
  openWindow: (route) => {
    openPopoutWindow(route);
  },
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

/** Turns an `imp://` deep link into a safe in-app route, or "" if invalid. */
function routeFromDeepLink(raw: string) {
  const parsed = URL.parse(raw);

  if (!parsed || parsed.protocol !== "imp:") {
    return "";
  }

  const combined = `/${parsed.hostname}${parsed.pathname}`.replaceAll(
    /\/+/g,
    "/"
  );

  return /^\/[A-Za-z0-9/_-]{0,120}$/.test(combined) ? combined : "";
}

function handleDeepLink(raw: string) {
  const route = routeFromDeepLink(raw);

  if (route === "") {
    return;
  }

  if (route === "/quick-ask") {
    quickAsk.show();

    return;
  }

  if (!window || window.isDestroyed()) {
    pendingDeepLink = route;
    revealMain();

    return;
  }

  revealMain();
  send("navigate", route);
}

function handleMeetingEvent(value: Json) {
  send("meeting", value);

  if (!meetingEventSchema.check(value)) {
    return;
  }

  const { phase } = value;

  const focused = Boolean(
    window && !window.isDestroyed() && window.isVisible() && window.isFocused()
  );

  tray.setMeeting({
    available: value.available ?? true,
    phase,
    app: value.app ?? "",
    title: value.title ?? "",
    startedAt: value.startedAt ?? 0,
  });

  if (window && !window.isDestroyed()) {
    // Indeterminate Dock progress while transcribing on-device.
    window.setProgressBar(phase === "transcribing" ? 2 : -1);
  }

  syncMeetingPresence(
    { phase, app: value.app ?? "", id: value.id ?? "" },
    focused,
    {
      onReveal: revealMain,
      onTranscribe: () => {
        helper.ask("meeting.start", { title: "" }).catch(report);
      },
      onDismiss: () => {
        helper.ask("meeting.dismiss", {}).catch(report);
      },
    }
  );
}

function wireMainWindow(made: BrowserWindow, maximized: boolean) {
  attachContextMenu(made.webContents);
  trackWindowBounds(made);
  made.once("ready-to-show", () => {
    if (maximized) {
      made.maximize();
    }

    made.show();

    if (pendingDeepLink !== "") {
      send("navigate", pendingDeepLink);
      pendingDeepLink = "";
    }
  });
  made.on("enter-full-screen", () => {
    send("fullscreen", true);
  });
  made.on("leave-full-screen", () => {
    send("fullscreen", false);
  });
  made.on("swipe", (_event, direction) => {
    if (direction === "left") {
      send("nav", "back");
    } else if (direction === "right") {
      send("nav", "forward");
    }
  });
  // Keep the main window alive in the background on macOS so notifications, Dock badge, shared folders, and call
  // detection keep running when the user presses ⌘W.
  made.on("close", (event) => {
    if (process.platform === "darwin" && !quitting && !agent) {
      event.preventDefault();
      made.hide();
    }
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
}

async function open() {
  const bounds = await loadWindowBounds();

  const made = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 380,
    minHeight: 560,
    title: "Imp",
    show: false,
    // The page draws the bars; the traffic lights sit in the sidebar's (shell.css, `--measure-traffic-lights`).
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 20 },
    backgroundColor: background(),
    webPreferences: {
      preload: path.join(import.meta.dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  window = made;
  wireMainWindow(made, bounds.maximized);
  made.loadURL(`${ORIGIN}/`).catch(report);
}

/** Only what the shell uses: notifications, writing to the clipboard, and the full screen. */
const ALLOWED = new Set([
  "notifications",
  "clipboard-sanitized-write",
  "fullscreen",
]);

async function start() {
  if (!agent && !app.requestSingleInstanceLock()) {
    app.quit();

    return;
  }

  await app.whenReady();
  await closeStorage();
  address = await savedHost();

  app.setAboutPanelOptions({
    applicationName: "Imp",
    applicationVersion: app.getVersion(),
    copyright: "Your own imp on macOS.",
  });

  serveApp(rendererDir(), host);
  // Dictation and meetings open the microphone in the helper, under the app's own permission.
  app.on("web-contents-created", (_, contents) => {
    contents.session.setPermissionRequestHandler(
      (_request, permission, done) => {
        done(ALLOWED.has(permission));
      }
    );
  });
  nativeTheme.on("updated", syncAllThemes);
  powerMonitor.on("resume", () => {
    send("resume", true);
    helper.ensureAlive().catch(report);
  });
  helper.on("meeting", handleMeetingEvent);
  helper.on("heard", (value) => {
    send("heard", value);
  });
  helper.on("speech", (value) => {
    send("speech", value);
  });
  setMenu([], menuActions);
  tray.start(rendererDir(), agent);
  quickAsk.register(agent);

  // Start the helper first so `helper.ready()` tracks it before the renderer sends its first meeting request.
  const helperStart = helper.start(
    path.join(app.getPath("userData"), "helper"),
    agent
  );

  await open();

  // Neither holds the window back: the helper and the updater's folder come up beside it.
  const [, stop] = await Promise.all([
    helperStart,
    watchUpdates((version) => {
      send("update", version);
    }),
  ]);

  stopUpdates = stop;
}

app.setName("Imp");

app.on("second-instance", (_event, argv) => {
  const link = argv.find((arg) => arg.startsWith("imp://"));

  if (link) {
    handleDeepLink(link);
  } else {
    revealMain();
  }
});

app.on("open-url", (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});

app.on("open-file", (event, filePath) => {
  event.preventDefault();

  const attach = async () => {
    const image = await readDroppedImage(filePath);

    if (image?.ok) {
      revealMain();
      send("attach-file", image);
    }
  };

  attach().catch(report);
});

start().catch((cause: unknown) => {
  report(cause);
  app.exit(1);
});

app.on("activate", () => {
  revealMain();
});

app.on("before-quit", () => {
  quitting = true;
  closePopouts();
});

// A Mac app stays open with no window; the Dock opens it again.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("will-quit", () => {
  stopUpdates?.();
  tray.destroy();
  quickAsk.destroy();
  releaseNotifications();
  helper.stop();
});
