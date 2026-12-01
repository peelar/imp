// The Mac app's session with Imp's cloud, which a Mac can't keep as a browser keeps its cookie. The app asks the
// cloud for a device code (RFC 8628, cloud/src/auth.ts), the person allows it at the cloud's /mac page in their
// browser, and polling then gets a session token. The token is kept encrypted by the Keychain (Electron's
// safeStorage), with the origin it is for, and goes in an Authorization header only to that origin (serve.ts), so
// another host never sees it and the page never holds it. A self-hosted host needs none, and is sent none.
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { compile, obj, opt, type Static, str } from "@earendil-works/pi-schema";
import { app, net, safeStorage } from "electron";

const MAC_CLIENT = "imp-mac";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

const sessionFile = () => path.join(app.getPath("userData"), "cloud-session");

const sessionSchema = compile(obj({ origin: str(), token: str() }));

type Session = { readonly origin: string; readonly token: string };

/** What the cloud's device steps answer; each field only where that step and outcome give it. */
const deviceSchema = obj(
  {
    device_code: opt(str()),
    user_code: opt(str()),
    verification_uri_complete: opt(str()),
    access_token: opt(str()),
    error: opt(str()),
  },
  { open: true }
);

const deviceAnswer = compile(deviceSchema);

type DeviceAnswer = Static<typeof deviceSchema>;

/** The session, once read from the Keychain; undefined before it is read, null when there is none. */
let kept: Session | null | undefined;

async function readSession() {
  try {
    const { result } = await safeStorage.decryptStringAsync(
      await readFile(sessionFile())
    );

    const value: unknown = JSON.parse(result);

    return sessionSchema.check(value) ? value : null;
  } catch {
    // None kept, or one this Mac can't read: the cloud refuses, and the person signs in again.
    return null;
  }
}

/** The Authorization header for a request to `origin`: the session kept for it, and none for any other. */
export async function sessionHeader(
  origin: string
): Promise<Record<string, string>> {
  kept ??= await readSession();

  return kept?.origin === origin
    ? { authorization: `Bearer ${kept.token}` }
    : {};
}

async function keep(session: Session) {
  kept = session;

  if (await safeStorage.isAsyncEncryptionAvailable()) {
    await writeFile(
      sessionFile(),
      await safeStorage.encryptStringAsync(JSON.stringify(session)),
      { mode: 0o600 }
    );
  }
}

export async function forgetSession() {
  kept = null;
  await rm(sessionFile(), { force: true });
}

/**
 * Logs this Mac out of Imp's cloud at `origin`: the cloud ends the session, and the app forgets it. A cloud that can't
 * be reached still has the app forget it, so the person is logged out here either way.
 */
export async function cloudSignOut(origin: string) {
  await net
    .fetch(`${origin}/api/auth/sign-out`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(await sessionHeader(origin)),
      },
      body: "{}",
      signal: AbortSignal.timeout(30_000),
    })
    .catch((cause: unknown) => {
      console.warn("cloud sign-out:", cause);
    });
  await forgetSession();
}

type DeviceRequest = {
  readonly client_id: string;
  readonly grant_type?: string;
  readonly device_code?: string;
};

async function ask(origin: string, step: string, body: DeviceRequest) {
  const response = await net.fetch(`${origin}/api/auth/${step}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });

  const reply: unknown = await response.json().catch(() => null);
  const empty: DeviceAnswer = {};

  return {
    status: response.status,
    reply: deviceAnswer.check(reply) ? reply : empty,
  };
}

/** The secret half of the code the person is allowing, while they are; it never leaves the main process. */
let deviceCode = "";

/** A new code to show, and the cloud's page that allows it. */
export async function cloudSignIn(origin: string) {
  const failed = {
    code: "",
    url: "",
    error: "Imp's cloud couldn't start signing in. Try again.",
  };

  try {
    const { status, reply } = await ask(origin, "device/code", {
      client_id: MAC_CLIENT,
    });

    const { user_code: code = "", verification_uri_complete: url = "" } = reply;

    deviceCode = reply.device_code ?? "";

    const usable = status === 200 && deviceCode !== "" && code !== "";

    return usable && url.startsWith(`${origin}/`)
      ? { code, url, error: "" }
      : failed;
  } catch {
    return failed;
  }
}

const ENDED = new Map([
  ["access_denied", "This Mac wasn't allowed. Sign in again to allow it."],
  ["expired_token", "That code ran out. Sign in again for a new one."],
]);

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

    const { access_token: token = "", error = "" } = reply;

    if (status === 200 && token !== "") {
      await keep({ origin, token });
      deviceCode = "";

      return { status: "in", error: "" };
    }

    if (error === "authorization_pending" || error === "slow_down") {
      return { status: "waiting", error: "" };
    }

    deviceCode = "";

    return {
      status: "ended",
      error:
        ENDED.get(error) ?? "Imp's cloud couldn't sign this Mac in. Try again.",
    };
  } catch {
    return { status: "waiting", error: "" };
  }
}
