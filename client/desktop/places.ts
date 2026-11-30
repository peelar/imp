// Where the Mac app keeps what it keeps, and the host it talks to. The app's own storage (Electron's userData) is
// ~/Library/Application Support/Imp/App, beside the updater's files in Imp/ (scripts/install-mac.sh). The host's address
// is host.json there, which the installer writes and Settings changes.
//
// The host is given, not assumed: today it is the address the person saved, or the one the installer wrote; a host
// that runs inside the app later answers here with its own loopback address, and nothing else changes.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { app, systemPreferences } from "electron";

export const SUPPORT = path.join(homedir(), "Library", "Application Support", "Imp");

/**
 * Where the updater and the app tell each other about a release: update.json, which the updater writes when one is
 * ready beside the running app, and `restart`, which Restart writes for the updater's launchd agent to see. It is the
 * folder the first Mac app used, because the agent installed then watches it, and an agent loads again only at login.
 */
export const UPDATES = path.join(homedir(), "Library", "Application Support", "exact", "dev.imp.app", "data");

/** Uses the app's storage: IMP_DATA when set (a walkthrough, on data of its own), else Imp/App beside the updater. */
export function useStorage(override: string) {
  const data = override || path.join(SUPPORT, "App");

  mkdirSync(data, { recursive: true, mode: 0o700 });
  app.setPath("userData", data);
}

const hostFile = () => path.join(app.getPath("userData"), "host.json");

const isAddress = (value: unknown): value is string => typeof value === "string" && /^https?:\/\/[^/?#\s]+$/.test(value);

/** The address the first Mac app kept in its defaults, a JSON string, for a Mac that updates from it. */
function earlierAddress() {
  try {
    const kept: unknown = JSON.parse(systemPreferences.getUserDefault("exact.state.hostAddress", "string"));

    return isAddress(kept) ? kept : "";
  } catch {
    return "";
  }
}

/** The host's address, without a trailing slash; "" before there is one. */
export function savedHost() {
  try {
    const kept: unknown = JSON.parse(readFileSync(hostFile(), "utf-8"));
    const host = typeof kept === "object" && kept !== null && "host" in kept ? kept.host : undefined;

    if (isAddress(host)) {
      return host;
    }
  } catch {
    // None saved yet, or a damaged file: the app asks for the address again.
  }

  const earlier = process.platform === "darwin" ? earlierAddress() : "";

  if (earlier !== "") {
    saveHost(earlier);
  }

  return earlier;
}

export function saveHost(address: string) {
  const host = address.trim().replace(/\/+$/, "");

  if (!isAddress(host)) {
    throw new Error("That is not a web address.");
  }

  writeFileSync(hostFile(), `${JSON.stringify({ host })}\n`, { mode: 0o600 });
}

/** Where the built renderer is: beside the main script in the app, and in client/dist in a checkout. */
export function rendererDir() {
  const packed = path.join(import.meta.dirname, "renderer");

  return existsSync(packed) ? packed : path.join(import.meta.dirname, "..", "..", "dist");
}
