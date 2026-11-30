// The Mac app and its updater (scripts/install-mac.sh, run by launchd) talk through two files: the updater writes
// update.json when a release is ready beside the running app, and Restart writes `restart`, which the updater's agent
// watches for; the app then quits, and the updater puts the release in place and opens it.
import { mkdirSync, readFileSync, watch, writeFileSync } from "node:fs";
import path from "node:path";
import { UPDATES } from "./places.ts";

const READY = path.join(UPDATES, "update.json");

/** The release waiting beside the app, such as \"v0.31.0\"; \"\" for none, or none written whole yet. */
export function readyVersion() {
  try {
    const kept: unknown = JSON.parse(readFileSync(READY, "utf-8"));
    const version = typeof kept === "object" && kept !== null && "version" in kept ? kept.version : "";

    return typeof version === "string" && /^v\d[\w.-]*$/.test(version) ? version : "";
  } catch {
    return "";
  }
}

/** Tells `changed` the ready release each time the updater writes or clears it. Answers how to stop. */
export function watchUpdates(changed: (version: string) => void) {
  mkdirSync(UPDATES, { recursive: true });

  let last = readyVersion();
  const watcher = watch(UPDATES, () => {
    const now = readyVersion();

    if (now !== last) {
      last = now;
      changed(now);
    }
  });

  return () => {
    watcher.close();
  };
}

/** Asks the updater to put the ready release in place; the caller quits next. */
export function askRestart() {
  mkdirSync(UPDATES, { recursive: true });
  writeFileSync(path.join(UPDATES, "restart"), "\n");
}
