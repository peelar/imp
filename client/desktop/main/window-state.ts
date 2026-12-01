// Remembers the main window's position, size and maximized state in `window-state.json`, clamped to the displays
// currently connected so unplugging a monitor never leaves Imp off-screen. On first launch, fits the primary display's
// work area rather than overflowing smaller MacBook screens.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { bool, compile, int, obj, opt } from "@earendil-works/pi-schema";
import { app, type BrowserWindow, type Rectangle, screen } from "electron";
import { report } from "./links.ts";
import { readKept } from "./places.ts";

const MIN_WIDTH = 380;
const MIN_HEIGHT = 560;
const IDEAL_WIDTH = 1440;
const IDEAL_HEIGHT = 900;

const stateSchema = compile(
  obj({
    x: opt(int()),
    y: opt(int()),
    width: int({ minimum: MIN_WIDTH, maximum: 10_000 }),
    height: int({ minimum: MIN_HEIGHT, maximum: 10_000 }),
    maximized: bool(),
  })
);

export type WindowBounds = {
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly width: number;
  readonly height: number;
  readonly maximized: boolean;
};

const stateFile = () => path.join(app.getPath("userData"), "window-state.json");

/** Whether at least a usable corner of `rect` lies inside `area`. */
const visibleIn = (rect: Rectangle, area: Rectangle) =>
  rect.x + rect.width > area.x + 80 &&
  rect.x < area.x + area.width - 80 &&
  rect.y + rect.height > area.y + 60 &&
  rect.y < area.y + area.height - 60;

/** Default size that fits comfortably inside the primary display's work area. */
function defaultBounds(): WindowBounds {
  const { workArea } = screen.getPrimaryDisplay();

  return {
    width: Math.max(MIN_WIDTH, Math.min(IDEAL_WIDTH, workArea.width - 80)),
    height: Math.max(MIN_HEIGHT, Math.min(IDEAL_HEIGHT, workArea.height - 60)),
    maximized: false,
  };
}

/** Clamps saved bounds to a connected display so the window never opens off-screen. */
function clampBounds(saved: WindowBounds): WindowBounds {
  if (saved.x === undefined || saved.y === undefined) {
    return {
      width: saved.width,
      height: saved.height,
      maximized: saved.maximized,
    };
  }

  const rect: Rectangle = {
    x: saved.x,
    y: saved.y,
    width: saved.width,
    height: saved.height,
  };

  const displays = screen.getAllDisplays();

  if (displays.some((display) => visibleIn(rect, display.workArea))) {
    return saved;
  }

  const { workArea } = screen.getPrimaryDisplay();
  const width = Math.min(saved.width, workArea.width);
  const height = Math.min(saved.height, workArea.height);

  return {
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + Math.round((workArea.height - height) / 2),
    width,
    height,
    maximized: saved.maximized,
  };
}

/** Reads the last saved window bounds, or computes a display-appropriate default. */
export async function loadWindowBounds(): Promise<WindowBounds> {
  const kept = await readKept(stateFile(), stateSchema);

  return kept ? clampBounds(kept) : defaultBounds();
}

async function saveBounds(window: BrowserWindow) {
  if (window.isDestroyed() || window.isFullScreen()) {
    return;
  }

  const bounds = window.getNormalBounds();

  const next: WindowBounds = {
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.max(MIN_WIDTH, Math.round(bounds.width)),
    height: Math.max(MIN_HEIGHT, Math.round(bounds.height)),
    maximized: window.isMaximized(),
  };

  await writeFile(stateFile(), `${JSON.stringify(next, undefined, 2)}\n`, {
    mode: 0o600,
  });
}

/** Follows `window`'s moves and resizes, persisting its bounds after a short pause. */
export function trackWindowBounds(window: BrowserWindow) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      saveBounds(window).catch(report);
    }, 300);
  };

  window.on("resize", schedule);
  window.on("move", schedule);
  window.on("maximize", schedule);
  window.on("unmaximize", schedule);
  window.on("close", () => {
    clearTimeout(timer);
    timer = undefined;
    saveBounds(window).catch(report);
  });
}
