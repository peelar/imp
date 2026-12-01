// Native image capture and file reading for the Mac app: interactive screen-region capture (`screencapture -i -x`,
// spawned asynchronously so main never blocks) and reading an image dropped onto the Dock icon.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { app, type BrowserWindow } from "electron";

export type CapturedImage =
  | {
      readonly ok: true;
      readonly data: string;
      readonly mimeType: string;
      readonly name: string;
    }
  | { readonly ok: false; readonly canceled: boolean };

const IMAGE_TYPES = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".gif", "image/gif"],
  [".webp", "image/webp"],
  [".heic", "image/heic"],
  [".heif", "image/heif"],
]);

/** Max raw file size accepted from a Dock drop before the renderer shrinks it. */
const MAX_DROP_BYTES = 20_000_000;

/** Lets the person select a region on screen with macOS's native crosshair and returns it as a PNG base64 payload. */
export async function captureScreenRegion(
  window: BrowserWindow | undefined,
  agent: boolean
): Promise<CapturedImage> {
  if (process.platform !== "darwin" || agent) {
    return { ok: false, canceled: true };
  }

  const file = path.join(
    app.getPath("temp"),
    `imp-capture-${randomUUID()}.png`
  );

  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      const child = spawn("/usr/sbin/screencapture", ["-i", "-x", file], {
        stdio: "ignore",
      });

      child.on("error", reject);
      child.on("close", resolve);
    });

    if (code !== 0) {
      return { ok: false, canceled: true };
    }

    const bytes = await readFile(file).catch(() => null);

    if (!bytes || bytes.length === 0) {
      return { ok: false, canceled: true };
    }

    if (window && !window.isDestroyed()) {
      window.show();
      window.focus();
    }

    return {
      ok: true,
      data: bytes.toString("base64"),
      mimeType: "image/png",
      name: "screenshot.png",
    };
  } finally {
    await rm(file, { force: true });
  }
}

/** Reads an image dropped onto the Imp Dock icon, returning null for unsupported or oversized files. */
export async function readDroppedImage(
  filePath: string
): Promise<CapturedImage | null> {
  const mimeType = IMAGE_TYPES.get(path.extname(filePath).toLowerCase());

  if (!mimeType) {
    return null;
  }

  try {
    const info = await stat(filePath);

    if (!info.isFile() || info.size === 0 || info.size > MAX_DROP_BYTES) {
      return null;
    }

    const bytes = await readFile(filePath);

    return {
      ok: true,
      data: bytes.toString("base64"),
      mimeType,
      name: path.basename(filePath),
    };
  } catch {
    return null;
  }
}
