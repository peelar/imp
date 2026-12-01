// The Mac app and its updater (scripts/install-mac.sh, run by launchd) talk through two files: the updater writes
// update.json when a release is ready beside the running app, and Restart writes `restart`, which the updater's agent
// watches for; the app then quits, and the updater puts the release in place and opens it.
import { watch } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { compile, obj, str } from "@earendil-works/pi-schema";
import { report } from "./links.ts";
import { readKept, UPDATES } from "./places.ts";

const READY = path.join(UPDATES, "update.json");

const ready = compile(
  obj({ version: str({ pattern: "^v\\d[\\w.-]*$" }) }, { open: true })
);

/** The release waiting beside the app, such as "v0.31.0"; "" for none, or none written whole yet. */
export const readyVersion = async () =>
  (await readKept(READY, ready))?.version ?? "";

/** Tells `changed` the ready release each time the updater writes or clears it. Answers how to stop. */
export async function watchUpdates(changed: (version: string) => void) {
  await mkdir(UPDATES, { recursive: true });

  let last = await readyVersion();

  const look = async () => {
    const now = await readyVersion();

    if (now !== last) {
      last = now;
      changed(now);
    }
  };

  const watcher = watch(UPDATES, () => {
    look().catch(report);
  });

  return () => {
    watcher.close();
  };
}

/** Asks the updater to put the ready release in place; the caller quits next. */
export async function askRestart() {
  await mkdir(UPDATES, { recursive: true });
  await writeFile(path.join(UPDATES, "restart"), "\n");
}
