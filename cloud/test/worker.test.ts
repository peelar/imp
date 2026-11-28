// The cloud Worker in Miniflare (workerd, as Cloudflare runs it), with D1 and the Imp objects kept in memory. Google
// can't be signed in to here, so the tests make sessions in D1 as Better Auth would after Google's callback, and
// present them as the Mac app does, in an Authorization header.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { compile, obj, str } from "@earendil-works/pi-schema";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { COMPATIBILITY_DATE, COMPATIBILITY_FLAGS } from "../compatibility.ts";

const root = path.join(import.meta.dirname, "..");
const URL_ = "https://imp.example.test";

/** What Better Auth answers a social sign-in with: where to send the browser. */
const signInAnswer = compile(obj({ url: str() }, { open: true }));

let mf: Miniflare;

before(async () => {
  const bundle = await build({
    entryPoints: [path.join(root, "src", "worker.ts")],
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2024",
    conditions: ["workerd", "worker", "browser"],
    mainFields: ["module", "main"],
    external: ["cloudflare:workers", "node:*"],
    write: false,
    logLevel: "silent",
  });

  mf = new Miniflare({
    // Listed, not scanned: Better Auth's bundle has an import() Miniflare can't follow, which workerd never runs.
    modules: [
      {
        type: "ESModule",
        path: "worker.mjs",
        contents: bundle.outputFiles[0]?.text ?? "",
      },
    ],
    compatibilityDate: COMPATIBILITY_DATE,
    compatibilityFlags: COMPATIBILITY_FLAGS,
    d1Databases: { DB: "auth" },
    durableObjects: { IMP: { className: "Imp", useSQLite: true } },
    bindings: {
      GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "test-secret",
      IMP_CLOUD_URL: URL_,
      INVITED_EMAILS: "ada@example.com, grace@example.com",
      BETTER_AUTH_SECRET: "a-test-secret-that-is-long-enough-for-better-auth",
    },
  });

  const db = await mf.getD1Database("DB");
  const migrations = path.join(root, "migrations");

  // In order, in one batch, as a deploy applies them.
  const statements = readdirSync(migrations)
    .toSorted()
    .flatMap((file) =>
      readFileSync(path.join(migrations, file), "utf-8")
        .split(";")
        .map((part) => part.replaceAll(/^--.*$/gm, "").trim())
        .filter(Boolean)
    );

  await db.batch(statements.map((statement) => db.prepare(statement)));
});

after(async () => {
  await mf.dispose();
});

/** A person Better Auth would have created after Google's callback, signed in with a session token. */
async function signedIn(id: string, email: string) {
  const db = await mf.getD1Database("DB");
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 86_400_000).toISOString();
  const token = `token-${id}`;

  await db
    .prepare(
      'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)'
    )
    .bind(id, id, email, now, now)
    .run();
  await db
    .prepare(
      'INSERT INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(`session-${id}`, later, token, now, now, id)
    .run();

  return { authorization: `Bearer ${token}` };
}

const get = async (pathname: string, headers: Record<string, string> = {}) =>
  await mf.dispatchFetch(`${URL_}${pathname}`, { headers });

test("someone who has not signed in gets the sign-in page, and the API turns them away", async () => {
  const page = await get("/");

  assert.equal(page.status, 200);
  assert.match(await page.text(), /Continue with Google/);

  const api = await get("/api/me");

  assert.equal(api.status, 401);
  await api.body?.cancel();
});

test("Continue with Google sends the person to Google, which sends them back to this address", async () => {
  const response = await mf.dispatchFetch(`${URL_}/api/auth/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: URL_ },
    body: JSON.stringify({ provider: "google", callbackURL: "/" }),
  });

  assert.equal(response.status, 200);

  const answer: unknown = await response.json();

  assert.ok(signInAnswer.check(answer));

  const google = new URL(answer.url);

  assert.equal(google.hostname, "accounts.google.com");
  assert.equal(
    google.searchParams.get("redirect_uri"),
    `${URL_}/api/auth/callback/google`
  );
});

test("each person reaches only their own Imp, whatever account header they send", async () => {
  const ada = await signedIn("ada", "ada@example.com");
  const grace = await signedIn("grace", "grace@example.com");

  const adas = await get("/api/me", ada);

  assert.equal(adas.status, 200);
  assert.deepEqual(await adas.json(), { account: "ada" });

  const spoofed = await get("/api/me", { ...grace, "x-imp-account": "ada" });

  assert.deepEqual(await spoofed.json(), { account: "grace" });
});

test("an Imp object refuses an account that isn't its owner's", async () => {
  await signedIn("linus", "linus@example.com");

  const namespace = await mf.getDurableObjectNamespace("IMP");
  const linus = namespace.get(namespace.idFromName("linus"));

  const owner = await linus.fetch(`${URL_}/api/me`, {
    headers: { "x-imp-account": "linus" },
  });

  assert.equal(owner.status, 200);
  await owner.body?.cancel();

  const other = await linus.fetch(`${URL_}/api/me`, {
    headers: { "x-imp-account": "mallory" },
  });

  assert.equal(other.status, 403);
  await other.body?.cancel();
});
