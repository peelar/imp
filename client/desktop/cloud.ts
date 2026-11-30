// The Mac app's session with Imp's cloud, which a Mac can't keep as a browser keeps its cookie. The app asks the
// cloud for a device code (RFC 8628, cloud/src/auth.ts), the person allows it at the cloud's /mac page in their
// browser, and polling then gets a session token. The token is kept encrypted by the Keychain (Electron's
// safeStorage), with the origin it is for, and goes in an Authorization header only to that origin (serve.ts), so
// another host never sees it and the page never holds it. A self-hosted host needs none, and is sent none.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { app, net, safeStorage } from "electron";

const MAC_CLIENT = "imp-mac";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

const sessionFile = () => path.join(app.getPath("userData"), "cloud-session");

type Session = { readonly origin: string; readonly token: string };

let kept: Session | undefined;

function readSession(): Session | undefined {
  try {
    const value: unknown = JSON.parse(safeStorage.decryptString(readFileSync(sessionFile())));

    if (
      typeof value === "object" &&
      value !== null &&
      "origin" in value &&
      "token" in value &&
      typeof value.origin === "string" &&
      typeof value.token === "string"
    ) {
      return { origin: value.origin, token: value.token };
    }
  } catch {
    // None kept, or one this Mac can't read: the cloud refuses, and the person signs in again.
  }

  return undefined;
}

/** The Authorization header for a request to `origin`: the session kept for it, and none for any other. */
export function sessionHeader(origin: string): Record<string, string> {
  kept ??= readSession();

  return kept && kept.origin === origin ? { authorization: `Bearer ${kept.token}` } : {};
}

function keep(session: Session) {
  kept = session;
  if (safeStorage.isEncryptionAvailable()) {
    writeFileSync(sessionFile(), safeStorage.encryptString(JSON.stringify(session)), { mode: 0o600 });
  }
}

export function forgetSession() {
  kept = undefined;
  rmSync(sessionFile(), { force: true });
}

async function ask(origin: string, step: string, body: object) {
  const response = await net.fetch(`${origin}/api/auth/${step}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const reply: unknown = await response.json().catch(() => ({}));

  return { status: response.status, reply: typeof reply === "object" && reply !== null ? reply : {} };
}

const text = (reply: object, key: string) => {
  const value: unknown = key in reply ? Reflect.get(reply, key) : undefined;

  return typeof value === "string" ? value : "";
};

/** The secret half of the code the person is allowing, while they are; it never leaves the main process. */
let deviceCode = "";

/** A new code to show, and the cloud's page that allows it. */
export async function cloudSignIn(origin: string) {
  const failed = { code: "", url: "", error: "Imp's cloud couldn't start signing in. Try again." };

  try {
    const { status, reply } = await ask(origin, "device/code", { client_id: MAC_CLIENT });
    const url = text(reply, "verification_uri_complete");
    const code = text(reply, "user_code");

    deviceCode = text(reply, "device_code");

    return status === 200 && deviceCode !== "" && code !== "" && url.startsWith(`${origin}/`)
      ? { code, url, error: "" }
      : failed;
  } catch {
    return failed;
  }
}

const ENDED: Record<string, string> = {
  access_denied: "This Mac wasn't allowed. Sign in again to allow it.",
  expired_token: "That code ran out. Sign in again for a new one.",
};

/** Whether the person has allowed the code yet: "waiting", "in" (the session is kept), or "ended" with why. */
export async function cloudPoll(origin: string) {
  if (deviceCode === "") {
    return { status: "ended", error: "" };
  }

  try {
    const { status, reply } = await ask(origin, "device/token", {
      client_id: MAC_CLIENT,
      grant_type: DEVICE_GRANT,
      device_code: deviceCode,
    });
    const token = text(reply, "access_token");
    const error = text(reply, "error");

    if (status === 200 && token !== "") {
      keep({ origin, token });
      deviceCode = "";

      return { status: "in", error: "" };
    }

    if (error === "authorization_pending" || error === "slow_down") {
      return { status: "waiting", error: "" };
    }

    deviceCode = "";

    return { status: "ended", error: ENDED[error] ?? "Imp's cloud couldn't sign this Mac in. Try again." };
  } catch {
    return { status: "waiting", error: "" };
  }
}
