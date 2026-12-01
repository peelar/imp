// Where the Mac app keeps what it keeps, and the host it talks to. The app's own storage (Electron's userData) is
// ~/Library/Application Support/Imp/App, beside the updater's files in Imp/ (scripts/install-mac.sh). The host's address
// is host.json there, which the installer writes and Settings changes.
//
// The host is given, not assumed: today it is the address the person saved, or the one the installer wrote; a host
// that runs inside the app later answers here with its own loopback address, and nothing else changes.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { compile, obj, str, type Validator } from "@earendil-works/pi-schema";
import { app, systemPreferences } from "electron";

const SUPPORT = path.join(homedir(), "Library", "Application Support", "Imp");

/**
 * Where the updater and the app tell each other about a release: update.json, which the updater writes when one is
 * ready beside the running app, and `restart`, which Restart writes for the updater's launchd agent to see. It is the
 * folder the first Mac app used, because the agent installed then watches it, and an agent loads again only at login.
 */
export const UPDATES = path.join(
  homedir(),
  "Library",
  "Application Support",
  "exact",
  "dev.imp.app",
  "data"
);

/** A host's address: http(s), a host and maybe a port, nothing after. */
const ADDRESS = "^https?://[^/?#\\s]+$";
const address = compile(str({ pattern: ADDRESS }));
const hostFile = compile(obj({ host: str({ pattern: ADDRESS }) }));

/**
 * Points the app's storage at IMP_DATA when set (a walkthrough, on data of its own), else Imp/App beside the updater.
 * Must run before the app is ready; Electron makes the folder.
 */
export function useStorage(override: string) {
  app.setPath("userData", override || path.join(SUPPORT, "App"));
}

/** Keeps the app's storage to the person alone, once the app is ready. */
export async function closeStorage() {
  await mkdir(app.getPath("userData"), { recursive: true, mode: 0o700 });
}

const hostPath = () => path.join(app.getPath("userData"), "host.json");

/** What `file` holds when it is what the app writes there; null when it is missing, damaged or holds else. */
export async function readKept<T>(file: string, expected: Validator<T>) {
  const text = await readFile(file, "utf-8").catch(() => "");

  try {
    const answer = expected.validate(JSON.parse(text));

    return answer.ok ? answer.value : null;
  } catch {
    // Missing or not JSON: read as nothing.
    return null;
  }
}

/** The address the first Mac app kept in its defaults, a JSON string, for a Mac that updates from it. */
function earlierAddress() {
  try {
    const kept = address.validate(
      JSON.parse(
        systemPreferences.getUserDefault("exact.state.hostAddress", "string")
      )
    );

    return kept.ok ? kept.value : "";
  } catch {
    return "";
  }
}

export async function saveHost(given: string) {
  const host = withoutTrailingSlashes(given.trim());

  if (!address.check(host)) {
    throw new Error("That is not a web address.");
  }

  await writeFile(hostPath(), `${JSON.stringify({ host })}\n`, { mode: 0o600 });
}

/** The host's address, without a trailing slash; "" before there is one, or when host.json is damaged. */
export async function savedHost() {
  const kept = await readKept(hostPath(), hostFile);

  if (kept) {
    return kept.host;
  }

  const earlier = process.platform === "darwin" ? earlierAddress() : "";

  if (earlier !== "") {
    await saveHost(earlier);
  }

  return earlier;
}

/** Where the built renderer is: beside the main script in the packaged app, and in client/dist in a checkout. */
export const rendererDir = () =>
  app.isPackaged
    ? path.join(import.meta.dirname, "renderer")
    : path.join(import.meta.dirname, "..", "..", "dist");

/** `address` without the slashes at its end. */
export function withoutTrailingSlashes(address: string) {
  let end = address.length;

  while (end > 0 && address[end - 1] === "/") {
    end -= 1;
  }

  return address.slice(0, end);
}
