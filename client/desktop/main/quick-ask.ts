// Global Quick-Ask floating panel (`⌥Space`): summonable from anywhere on the Mac to send a message, dictate, jump to
// an installed app, or start recording a meeting without switching Spaces. Loads `${ORIGIN}/quick-ask` in the same
// sandboxed renderer, hides on blur or Escape, and keeps its background matched to nativeTheme.
import path from "node:path";
import { BrowserWindow, globalShortcut, nativeTheme, screen } from "electron";
import { openLink, report } from "./links.ts";
import { ORIGIN } from "./serve.ts";

const SHORTCUT = "Option+Space";
const WIDTH = 620;
const HEIGHT = 260;

const background = () =>
  nativeTheme.shouldUseDarkColors ? "#0d0d0d" : "#ffffff";

export class QuickAskPanel {
  #window: BrowserWindow | undefined;
  #registered = false;

  /** Registers the global Option+Space shortcut (skipped under automated walkthroughs). */
  register(agent: boolean) {
    if (agent || process.platform !== "darwin") {
      return;
    }

    try {
      this.#registered = globalShortcut.register(SHORTCUT, () => {
        this.toggle();
      });
    } catch (cause: unknown) {
      report(cause);
    }
  }

  toggle() {
    if (
      this.#window &&
      !this.#window.isDestroyed() &&
      this.#window.isVisible()
    ) {
      this.hide();

      return;
    }

    this.show();
  }

  show() {
    const panel = this.#ensure();
    const cursor = screen.getCursorScreenPoint();
    const { workArea } = screen.getDisplayNearestPoint(cursor);
    const x = Math.round(workArea.x + (workArea.width - WIDTH) / 2);
    const y = Math.round(workArea.y + Math.min(180, workArea.height * 0.2));

    panel.setPosition(x, y, false);
    panel.show();
    panel.focus();
    panel.webContents.send("imp:quick-ask-open", true);
  }

  hide() {
    if (this.#window && !this.#window.isDestroyed()) {
      this.#window.hide();
    }
  }

  syncTheme() {
    if (this.#window && !this.#window.isDestroyed()) {
      this.#window.setBackgroundColor(background());
    }
  }

  #ensure() {
    if (this.#window && !this.#window.isDestroyed()) {
      return this.#window;
    }

    const panel = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      frame: false,
      show: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: true,
      backgroundColor: background(),
      webPreferences: {
        preload: path.join(import.meta.dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: true,
      },
    });

    panel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    panel.on("blur", () => {
      panel.hide();
    });
    panel.on("closed", () => {
      this.#window = undefined;
    });
    panel.webContents.setWindowOpenHandler(({ url }) => {
      openLink(url).catch(report);

      return { action: "deny" };
    });
    panel.webContents.on("will-navigate", (event, url) => {
      if (!url.startsWith(`${ORIGIN}/`)) {
        event.preventDefault();
        openLink(url).catch(report);
      }
    });
    panel.loadURL(`${ORIGIN}/quick-ask`).catch(report);
    this.#window = panel;

    return panel;
  }

  destroy() {
    if (this.#registered) {
      globalShortcut.unregister(SHORTCUT);
      this.#registered = false;
    }

    if (this.#window && !this.#window.isDestroyed()) {
      this.#window.destroy();
    }

    this.#window = undefined;
  }
}
