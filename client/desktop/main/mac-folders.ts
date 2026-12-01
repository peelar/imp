// The folders the person shared from this Mac (docs/mac.md), and the imp's requests done in them. The list is kept in
// the app's storage (mac-folders.json); the shell reports it to the host. Every request's paths are checked here again,
// whatever the host checked: each must be a plain full path inside a shared folder once links are followed. Nothing
// the person had is lost: trash goes to the Mac's Trash, and write and move never replace an item already there.
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { arr, compile, obj, str } from "@earendil-works/pi-schema";
import { app, dialog, shell, type BrowserWindow } from "electron";
import { readKept } from "./places.ts";

export type Folder = { readonly name: string; readonly path: string };

const listFile = () => path.join(app.getPath("userData"), "mac-folders.json");

const folderList = compile(arr(obj({ name: str(), path: str() })));

/** The shared folders; none when the list is missing or damaged. */
export const folders = async (): Promise<readonly Folder[]> =>
  (await readKept(listFile(), folderList)) ?? [];

async function keep(list: readonly Folder[]) {
  await writeFile(listFile(), `${JSON.stringify(list, undefined, 2)}\n`, {
    mode: 0o600,
  });

  return list;
}

/** Asks the person for a folder to share, in macOS's own panel; answers the list after. */
export async function chooseFolder(window: BrowserWindow | undefined) {
  const options = {
    properties: ["openDirectory" as const, "createDirectory" as const],
    buttonLabel: "Share",
  };

  const chosen = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);

  const [picked] = chosen.filePaths;
  const now = await folders();

  if (chosen.canceled || picked === undefined) {
    return now;
  }

  const real = await realpath(picked);

  return now.some((f) => f.path === real)
    ? now
    : await keep([...now, { name: path.basename(real) || real, path: real }]);
}

export const removeFolder = async (at: string) =>
  await keep((await folders()).filter((f) => f.path !== at));

/** Adds folders dropped onto Settings → Your Mac, keeping only verified directories on disk. */
export async function addFolders(paths: readonly string[]) {
  const [now, candidates] = await Promise.all([
    folders(),
    Promise.all(
      paths.map(async (at) => {
        if (at === "") {
          return null;
        }

        try {
          const real = await realpath(at);
          const info = await stat(real);

          return info.isDirectory() ? real : null;
        } catch {
          return null;
        }
      })
    ),
  ]);

  const seen = new Set(now.map((f) => f.path));
  const added: Folder[] = [];

  for (const real of candidates) {
    if (real !== null && !seen.has(real)) {
      seen.add(real);
      added.push({ name: path.basename(real) || real, path: real });
    }
  }

  return added.length > 0 ? await keep([...now, ...added]) : now;
}

/** Opens a shared folder in Finder, only if it is currently shared with Imp. */
export async function revealFolder(at: string) {
  const shared = await folders();

  if (shared.some((f) => f.path === at)) {
    shell.showItemInFolder(at);
  }
}

const plain = (at: string) =>
  at.startsWith("/") &&
  at.length > 1 &&
  path.posix.normalize(at) === at &&
  !at.endsWith("/");

const isMissing = (cause: unknown) =>
  cause instanceof Error && "code" in cause && cause.code === "ENOENT";

/** `at` with every link followed: its deepest part that exists resolved, and the rest of it after that. */
async function resolved(at: string) {
  let existing = at;
  let rest = "";

  for (;;) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- each step looks at the parent of the last, one at a time.
      const real = await realpath(existing);

      return rest === "" ? real : path.join(real, rest);
    } catch (cause) {
      if (!isMissing(cause) || existing === "/") {
        throw cause;
      }

      rest =
        rest === ""
          ? path.basename(existing)
          : path.join(path.basename(existing), rest);
      existing = path.dirname(existing);
    }
  }
}

/**
 * Checks `at` against the shared folders: "in" lets it be a shared folder itself, "under" only something inside one.
 * The deepest part that exists is resolved, so a link inside a folder can't lead out of it.
 */
async function checked(at: string, where: "in" | "under") {
  if (!plain(at)) {
    throw new Error(`${at} is not a full path.`);
  }

  const [shared, real] = await Promise.all([folders(), resolved(at)]);

  const inside = shared.some(
    (f) => real.startsWith(`${f.path}/`) || (where === "in" && real === f.path)
  );

  if (!inside) {
    throw new Error(`${at} is not in a folder shared with your imp.`);
  }

  return real;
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
      const info = await stat(path.join(folder, name)).catch(() => null);

      return info
        ? [
            {
              name,
              kind: info.isDirectory() ? "folder" : "file",
              size: info.isDirectory() ? 0 : info.size,
              modified: info.mtime.toISOString(),
            },
          ]
        : [];
    })
  );

  return {
    entries: entries.flat().sort((a, b) => a.name.localeCompare(b.name)),
  };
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
    throw new Error(
      `${at} is too large to read (${Math.round(info.size / 1024)} KB).`
    );
  }

  const bytes = await readFile(file);

  if (bytes.includes(0)) {
    throw new Error(`${at} is not a text file.`);
  }

  return { text: bytes.toString("utf-8") };
}

export type Request = {
  readonly op: string;
  readonly path: string;
  readonly to: string;
  readonly text: string;
};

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
