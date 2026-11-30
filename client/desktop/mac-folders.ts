// The folders the person shared from this Mac (docs/mac.md), and the imp's requests done in them. The list is kept in
// the app's storage (mac-folders.json); the shell reports it to the host. Every request's paths are checked here again,
// whatever the host checked: each must be a plain full path inside a shared folder once links are followed. Nothing
// the person had is lost: trash goes to the Mac's Trash, and write and move never replace an item already there.
import { lstat, mkdir, readdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { app, dialog, shell, type BrowserWindow } from "electron";

export type Folder = { readonly name: string; readonly path: string };

const listFile = () => path.join(app.getPath("userData"), "mac-folders.json");

/** The shared folders; none when the list is missing or damaged. */
export function folders(): Folder[] {
  try {
    const kept: unknown = JSON.parse(readFileSync(listFile(), "utf-8"));

    return Array.isArray(kept)
      ? kept.flatMap((f: unknown) =>
          typeof f === "object" && f !== null && "name" in f && "path" in f && typeof f.name === "string" && typeof f.path === "string"
            ? [{ name: f.name, path: f.path }]
            : []
        )
      : [];
  } catch {
    return [];
  }
}

function keep(list: readonly Folder[]) {
  writeFileSync(listFile(), `${JSON.stringify(list, undefined, 2)}\n`, { mode: 0o600 });

  return [...list];
}

/** Asks the person for a folder to share, in macOS's own panel; answers the list after. */
export async function chooseFolder(window: BrowserWindow | undefined) {
  const options = { properties: ["openDirectory" as const, "createDirectory" as const], buttonLabel: "Share" };
  const chosen = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
  const [picked] = chosen.filePaths;
  const now = folders();

  if (chosen.canceled || picked === undefined) {
    return now;
  }

  const real = await realpath(picked);

  return now.some((f) => f.path === real) ? now : keep([...now, { name: path.basename(real) || real, path: real }]);
}

export function removeFolder(at: string) {
  return keep(folders().filter((f) => f.path !== at));
}

const plain = (at: string) => at.startsWith("/") && at.length > 1 && path.posix.normalize(at) === at && !at.endsWith("/");

/**
 * Checks `at` against the shared folders: \"in\" lets it be a shared folder itself, \"under\" only something inside one.
 * The deepest part that exists is resolved, so a link inside a folder can't lead out of it.
 */
async function checked(at: string, where: "in" | "under") {
  if (!plain(at)) {
    throw new Error(`${at} is not a full path.`);
  }

  let existing = at;
  let rest = "";

  for (;;) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- each step looks at the parent of the last, one at a time.
      const real = await realpath(existing);
      const resolved = rest === "" ? real : path.join(real, rest);
      const inside = folders().some((f) =>
        where === "in" ? resolved === f.path || resolved.startsWith(`${f.path}/`) : resolved.startsWith(`${f.path}/`)
      );

      if (!inside) {
        throw new Error(`${at} is not in a folder shared with your imp.`);
      }

      return resolved;
    } catch (cause) {
      const missing = cause instanceof Error && "code" in cause && cause.code === "ENOENT";

      if (!missing || existing === "/") {
        throw cause;
      }

      rest = rest === "" ? path.basename(existing) : path.join(path.basename(existing), rest);
      existing = path.dirname(existing);
    }
  }
}

async function absent(at: string) {
  try {
    await lstat(at);
  } catch {
    return;
  }

  throw new Error(`${at} is already there. Choose another name.`);
}

async function list(at: string) {
  const folder = await checked(at, "in");
  const names = (await readdir(folder)).filter((name) => !name.startsWith("."));
  const entries = await Promise.all(
    names.map(async (name) => {
      const info = await stat(path.join(folder, name)).catch(() => undefined);

      return info
        ? [{ name, kind: info.isDirectory() ? "folder" : "file", size: info.isDirectory() ? 0 : info.size, modified: info.mtime.toISOString() }]
        : [];
    })
  );

  return { entries: entries.flat().sort((a, b) => a.name.localeCompare(b.name)) };
}

/** The most of a file the imp reads: it is sent to the model, as a message is. */
const MOST = 1_000_000;

async function read(at: string) {
  const file = await checked(at, "in");
  const info = await stat(file);

  if (info.isDirectory()) {
    throw new Error(`${at} is a folder. List it instead.`);
  }

  if (info.size > MOST) {
    throw new Error(`${at} is too large to read (${Math.round(info.size / 1024)} KB).`);
  }

  const bytes = await readFile(file);

  if (bytes.includes(0)) {
    throw new Error(`${at} is not a text file.`);
  }

  return { text: bytes.toString("utf-8") };
}

export type Request = { readonly op: string; readonly path: string; readonly to: string; readonly text: string };

/** Does one request, and answers what the host reads of it (host/src/mac/requests.ts). */
export async function macDo({ op, path: at, to, text }: Request) {
  switch (op) {
    case "list": {
      return await list(at);
    }
    case "read": {
      return await read(at);
    }
    case "write": {
      const file = await checked(at, "under");

      await writeFile(file, text, { flag: "wx" });

      return { path: at };
    }
    case "folder": {
      const made = await checked(at, "under");

      await absent(made);
      await mkdir(made);

      return { path: at };
    }
    case "move": {
      const from = await checked(at, "under");
      const into = await checked(to, "under");

      await absent(into);
      await rename(from, into);

      return { path: to };
    }
    case "trash": {
      await shell.trashItem(await checked(at, "under"));

      return { path: at };
    }
    default: {
      throw new Error(`Imp can't ${op} on your Mac.`);
    }
  }
}
