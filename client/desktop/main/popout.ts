// Secondary pop-out windows: lets a person open an app or the imp's computer in a window of its own beside other work.
// Each pop-out keeps the same sandboxed preload, navigation guards, context menu, and theme sync as the main window.
import path from "node:path";
import { BrowserWindow, nativeTheme } from "electron";
import { attachContextMenu } from "./context-menu.ts";
import { openLink, report } from "./links.ts";
import { ORIGIN } from "./serve.ts";

const background = () =>
  nativeTheme.shouldUseDarkColors ? "#0d0d0d" : "#ffffff";

const opened = new Set<BrowserWindow>();

/** Opens a safe in-app route (such as `/github` or `/computer`) in a new Imp window. */
export function openPopoutWindow(route: string) {
  const clean = route.startsWith("/") ? route : `/${route}`;

  const child = new BrowserWindow({
    width: 960,
    height: 760,
    minWidth: 380,
    minHeight: 500,
    title: "Imp",
    show: false,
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

  opened.add(child);
  attachContextMenu(child.webContents);
  child.once("ready-to-show", () => {
    child.show();
  });
  child.on("enter-full-screen", () => {
    child.webContents.send("imp:fullscreen", true);
  });
  child.on("leave-full-screen", () => {
    child.webContents.send("imp:fullscreen", false);
  });
  child.on("swipe", (_event, direction) => {
    if (direction === "left") {
      child.webContents.send("imp:nav", "back");
    } else if (direction === "right") {
      child.webContents.send("imp:nav", "forward");
    }
  });
  child.webContents.setWindowOpenHandler(({ url }) => {
    openLink(url).catch(report);

    return { action: "deny" };
  });
  child.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) {
      event.preventDefault();
      openLink(url).catch(report);
    }
  });
  child.on("closed", () => {
    opened.delete(child);
  });
  child.loadURL(`${ORIGIN}${clean}`).catch(report);
}

/** Updates every open pop-out window's background color when the theme changes. */
export function syncPopoutThemes() {
  const color = background();

  for (const win of opened) {
    if (!win.isDestroyed()) {
      win.setBackgroundColor(color);
    }
  }
}

/** Closes every pop-out window when quitting. */
export function closePopouts() {
  for (const win of opened) {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
}
