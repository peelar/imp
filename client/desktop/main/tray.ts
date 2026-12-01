// The Mac app's Menu Bar icon (Tray) and Dock right-click menu: quick access to Imp, Quick Ask (⌥Space), installed
// apps, live meeting status with elapsed recording time (even while Imp sits behind Zoom or has no window open), and
// waiting items. Uses the monochrome Imp silhouette as a macOS template image so it follows light and dark menu bars.
import path from "node:path";
import {
  app,
  Menu,
  type MenuItemConstructorOptions,
  nativeImage,
  Tray,
} from "electron";

export type TrayAppItem = { readonly id: string; readonly name: string };

export type TrayMeeting = {
  readonly available: boolean;
  readonly phase: string;
  readonly app: string;
  readonly title: string;
  readonly startedAt: number;
};

type TrayActions = {
  readonly openMain: () => void;
  readonly quickAsk: () => void;
  readonly newChat: () => void;
  readonly openApp: (id: string) => void;
  readonly meetingAction: (op: "start" | "stop" | "dismiss") => void;
  readonly quit: () => void;
};

const SEPARATOR: MenuItemConstructorOptions = { type: "separator" };

/** Elapsed minutes and seconds ("04:12") from a recording's start timestamp. */
function elapsed(startedAt: number) {
  const total = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const minutes = String(Math.floor(total / 60)).padStart(2, "0");
  const seconds = String(total % 60).padStart(2, "0");

  return `${minutes}:${seconds}`;
}

function meetingItems(
  meeting: TrayMeeting | undefined,
  actions: TrayActions
): MenuItemConstructorOptions[] {
  if (!meeting?.available) {
    return [];
  }

  if (meeting.phase === "offered") {
    return [
      {
        label: `Transcribe ${meeting.app || "Call"}`,
        click: () => {
          actions.meetingAction("start");
        },
      },
      {
        label: "Dismiss Call Offer",
        click: () => {
          actions.meetingAction("dismiss");
        },
      },
      SEPARATOR,
    ];
  }

  if (meeting.phase === "recording") {
    return [
      { label: `Recording ${meeting.title || "Meeting"}…`, enabled: false },
      {
        label: "Stop and Transcribe",
        click: () => {
          actions.meetingAction("stop");
        },
      },
      SEPARATOR,
    ];
  }

  if (meeting.phase === "transcribing") {
    return [
      { label: `Transcribing ${meeting.title || "Meeting"}…`, enabled: false },
      SEPARATOR,
    ];
  }

  return [
    {
      label: "Record a Meeting",
      click: () => {
        actions.meetingAction("start");
      },
    },
    SEPARATOR,
  ];
}

export class DesktopTray {
  #tray: Tray | undefined;
  #apps: readonly TrayAppItem[] = [];
  #meeting: TrayMeeting | undefined;
  #waiting = 0;
  #ticker: ReturnType<typeof setInterval> | undefined;
  readonly #actions: TrayActions;

  constructor(actions: TrayActions) {
    this.#actions = actions;
  }

  /** Creates the menu bar icon and initial Dock menu (skipped under automated walkthroughs). */
  start(rendererDir: string, agent: boolean) {
    if (process.platform !== "darwin") {
      return;
    }

    this.#refreshDock();

    if (agent) {
      return;
    }

    const iconPath = path.join(
      rendererDir,
      "assets",
      "icons",
      "app",
      "favicon-64.png"
    );

    const image = nativeImage
      .createFromPath(iconPath)
      .resize({ width: 18, height: 18, quality: "best" });

    image.setTemplateImage(true);
    this.#tray = new Tray(image);
    this.#tray.setToolTip("Imp");
    this.#refreshTray();
  }

  setApps(apps: readonly TrayAppItem[]) {
    this.#apps = apps;
    this.#refreshTray();
    this.#refreshDock();
  }

  setWaiting(count: number) {
    this.#waiting = count;
    this.#refreshTray();
  }

  setMeeting(meeting: TrayMeeting) {
    this.#meeting = meeting;

    if (meeting.phase === "recording" && !this.#ticker) {
      this.#ticker = setInterval(() => {
        this.#updateTitle();
      }, 1000);
    } else if (meeting.phase !== "recording" && this.#ticker) {
      clearInterval(this.#ticker);
      this.#ticker = undefined;
    }

    this.#refreshTray();
    this.#refreshDock();
  }

  #updateTitle() {
    if (!this.#tray) {
      return;
    }

    if (this.#meeting?.phase === "recording" && this.#meeting.startedAt > 0) {
      this.#tray.setTitle(` ● ${elapsed(this.#meeting.startedAt)}`, {
        fontType: "monospacedDigit",
      });
    } else if (this.#meeting?.phase === "transcribing") {
      this.#tray.setTitle(" …");
    } else if (this.#waiting > 0) {
      this.#tray.setTitle(` ${this.#waiting}`, {
        fontType: "monospacedDigit",
      });
    } else {
      this.#tray.setTitle("");
    }
  }

  #refreshTray() {
    if (!this.#tray) {
      return;
    }

    this.#updateTitle();

    const appEntries: MenuItemConstructorOptions[] =
      this.#apps.length > 0
        ? [
            ...this.#apps.map((entry) => ({
              label: entry.name,
              click: () => {
                this.#actions.openApp(entry.id);
              },
            })),
            SEPARATOR,
          ]
        : [];

    const menu = Menu.buildFromTemplate([
      ...meetingItems(this.#meeting, this.#actions),
      {
        label: "Open Imp",
        click: () => {
          this.#actions.openMain();
        },
      },
      {
        label: "Quick Ask…",
        accelerator: "Option+Space",
        click: () => {
          this.#actions.quickAsk();
        },
      },
      {
        label: "New Chat",
        click: () => {
          this.#actions.newChat();
        },
      },
      SEPARATOR,
      ...appEntries,
      {
        label: "Quit Imp",
        accelerator: "Command+Q",
        click: () => {
          this.#actions.quit();
        },
      },
    ]);

    this.#tray.setContextMenu(menu);
  }

  #refreshDock() {
    if (process.platform !== "darwin" || !app.dock) {
      return;
    }

    const appEntries: MenuItemConstructorOptions[] =
      this.#apps.length > 0
        ? [
            SEPARATOR,
            ...this.#apps.map((entry) => ({
              label: entry.name,
              click: () => {
                this.#actions.openApp(entry.id);
              },
            })),
          ]
        : [];

    app.dock.setMenu(
      Menu.buildFromTemplate([
        {
          label: "New Chat",
          click: () => {
            this.#actions.newChat();
          },
        },
        {
          label: "Quick Ask…",
          click: () => {
            this.#actions.quickAsk();
          },
        },
        ...meetingItems(this.#meeting, this.#actions),
        ...appEntries,
      ])
    );
  }

  destroy() {
    if (this.#ticker) {
      clearInterval(this.#ticker);
      this.#ticker = undefined;
    }

    this.#tray?.destroy();
    this.#tray = undefined;
  }
}
