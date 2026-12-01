// The versions a save replaced, which Undo restores: every one for 48 hours, and the newest one for as long as it is
// the newest.
//
//   code/<id>/history/<ms>/         one saved-over version, named by when the save happened
//     code/                         its files; none when the save made the app
//     data.sqlite                   the app's data as the save found it; none when the app had no data
//     meta.json                     { schema: how many migrations that data had }
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { compile, int, obj } from "@earendil-works/pi-schema";
import { readAppFiles } from "../apps/apps.ts";
import { type CodeFolders, writeApp } from "./code.ts";
import { HISTORY_MS, type SavedOver, type VersionHistory } from "./kept.ts";

const metaJson = compile(obj({ schema: int() }));

export type VersionHistoryOptions = {
  readonly folders: CodeFolders;
  /** A saved-over version keeps a copy of the live data, and how many migrations it had. */
  readonly data: {
    readonly snapshot: (id: string, file: string) => void;
    readonly schemaVersion: (id: string) => number;
  };
};

/** What meta.json says, which the host wrote; throws when the file is missing, is not JSON or says something else. */
function readMeta(file: string) {
  const meta: unknown = JSON.parse(readFileSync(file, "utf-8"));

  if (!metaJson.check(meta)) {
    throw new Error(
      `${file} does not say how many migrations the saved-over data had.`
    );
  }

  return meta;
}

export function versionHistory(options: VersionHistoryOptions): VersionHistory {
  const { folders, data } = options;

  /** The app's saved-over versions, oldest first. */
  const entries = (id: string) => {
    const dir = folders.history(id);

    return existsSync(dir)
      ? readdirSync(dir)
          .flatMap((name) => (/^\d+$/.test(name) ? [Number(name)] : []))
          .sort((a, b) => a - b)
      : [];
  };

  const dirOf = (id: string, at: number) =>
    path.join(folders.history(id), String(at));

  const savedOver = (id: string, at: number): SavedOver => {
    const dir = dirOf(id, at);
    const code = path.join(dir, "code");

    return {
      id,
      at,
      schema: readMeta(path.join(dir, "meta.json")).schema,
      files: existsSync(code) ? readAppFiles(code) : undefined,
      data: path.join(dir, "data.sqlite"),
    };
  };

  return {
    latest(id) {
      const at = entries(id).at(-1);

      return at === undefined ? undefined : savedOver(id, at);
    },
    keep(id, live) {
      const at = Date.now();
      const dir = dirOf(id, at);
      const copy = path.join(dir, "data.sqlite");

      mkdirSync(dir, { recursive: true });

      if (live) {
        writeApp(path.join(dir, "code"), live);
        data.snapshot(id, copy);
      }

      writeFileSync(
        path.join(dir, "meta.json"),
        JSON.stringify({ schema: data.schemaVersion(id) })
      );

      return { id, at, data: copy };
    },
    forget({ id, at }) {
      rmSync(dirOf(id, at), { recursive: true, force: true });
    },
    prune(id) {
      for (const at of entries(id).slice(0, -1)) {
        if (Date.now() - at > HISTORY_MS) {
          rmSync(dirOf(id, at), { recursive: true, force: true });
        }
      }
    },
  };
}
