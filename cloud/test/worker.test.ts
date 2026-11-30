// The cloud Worker in Miniflare (workerd, as Cloudflare runs it), with D1 and the Imp objects kept in memory. Google
// can't be signed in to here, so the tests make sessions in D1 as Better Auth would after Google's callback, and
// present them as the Mac app does, in an Authorization header.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import { builtinModules } from "node:module";
import path from "node:path";
import { after, before, test } from "node:test";
import { compile, int, obj, str } from "@earendil-works/pi-schema";
import { build } from "esbuild";
import { createFetchMock, Miniflare } from "miniflare";
import { COMPATIBILITY_DATE, COMPATIBILITY_FLAGS } from "../compatibility.ts";

const root = path.join(import.meta.dirname, "..");
const URL_ = "https://imp.example.test";

/** What Better Auth answers a social sign-in with: where to send the browser. */
const signInAnswer = compile(obj({ url: str() }, { open: true }));

/** Where a Node server listens on TCP. */
const listening = compile(obj({ port: int() }, { open: true }));

let mf: Miniflare;

/**
 * What the fake model was asked, each request's body. It answers with REPLY, streamed in two parts; asked to remember
 * (REMEMBER) it calls the remember tool first, and asked to reflect on a run it finds nothing to keep.
 */
const asked: string[] = [];
const REPLY = "Hello from your own model.";
const REMEMBER = "Remember that I like green tea";

/** A tool call in a streamed reply. */
type ToolCallDelta = {
  readonly index: number;
  readonly id: string;
  readonly type: "function";
  readonly function: { readonly name: string; readonly arguments: string };
};

/** A part of a streamed reply. */
type Delta = {
  readonly role?: string;
  readonly content?: string;
  readonly tool_calls?: readonly ToolCallDelta[];
};

/** What the model says to a request: a tool call, or words. */
function answerTo(body: string): readonly Delta[] {
  if (body.includes("long-term memory of Imp")) {
    return [
      { role: "assistant", content: '{"remember":[],"relate":[],"forget":[]}' },
    ];
  }

  if (body.includes(REMEMBER) && !body.includes('"role":"tool"')) {
    const args = { about: "user", facts: ["Likes green tea"] };

    return [
      {
        role: "assistant",
        tool_calls: [
          {
            index: 0,
            id: "call-1",
            type: "function",
            function: { name: "remember", arguments: JSON.stringify(args) },
          },
        ],
      },
    ];
  }

  return [
    { role: "assistant", content: REPLY.slice(0, 6) },
    { content: REPLY.slice(6) },
  ];
}

/** An API that speaks OpenAI's Chat Completions, as the person's key reaches it. */
const model = http.createServer((req, res) => {
  let body = "";

  req.on("data", (chunk: Buffer) => {
    body += chunk.toString();
  });
  req.on("end", () => {
    if (req.url?.endsWith("/models")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "m" }] }));

      return;
    }

    asked.push(body);
    res.writeHead(200, { "content-type": "text/event-stream" });

    const chunk = (delta: Delta, finish: string | null = null) =>
      `data: ${JSON.stringify({ id: "r", object: "chat.completion.chunk", created: 1, model: "m", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;

    const parts = answerTo(body);

    for (const part of parts) {
      res.write(chunk(part));
    }

    res.write(chunk({}, parts[0]?.tool_calls ? "tool_calls" : "stop"));
    res.end("data: [DONE]\n\n");
  });
});

before(async () => {
  await new Promise<void>((resolve) => {
    model.listen(0, "127.0.0.1", resolve);
  });

  const bundle = await build({
    entryPoints: [path.join(root, "src", "worker.ts")],
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2024",
    conditions: ["workerd", "worker", "browser"],
    mainFields: ["module", "main"],
    // Node's modules, also by their bare names, as the reference memory server imports them: workerd has them.
    external: ["cloudflare:workers", "node:*", ...builtinModules],
    write: false,
    logLevel: "silent",
  });

  // The repository's Mac installer is this checkout's; every other request goes out as it is.
  const github = createFetchMock();

  github.enableNetConnect();
  github
    .get("https://raw.githubusercontent.com")
    .intercept({ path: "/peelar/imp/main/scripts/install-mac.sh" })
    .reply(
      200,
      readFileSync(path.join(root, "..", "scripts", "install-mac.sh"), "utf-8")
    );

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
    workerLoaders: { LOADER: {} },
    fetchMock: github,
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
  model.close();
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

test("someone who has not signed in gets the landing page, and the API turns them away", async () => {
  const page = await get("/");

  assert.equal(page.status, 200);

  const html = await page.text();

  assert.match(html, /Sign in with Google/);
  assert.ok(html.includes(`curl -fsSL ${URL_}/install-mac.sh | sh`));

  const api = await get("/api/me");

  assert.equal(api.status, 401);
  await api.body?.cancel();
});

test("the Mac installer comes pointed at this cloud", async () => {
  const response = await get("/install-mac.sh");

  assert.equal(response.status, 200);

  const script = await response.text();

  assert.match(
    script,
    /^HOST="\$\{IMP_HOST:-https:\/\/imp\.example\.test\}"$/m
  );
  assert.match(script, /^REPO="\$\{IMP_REPO:-peelar\/imp\}"$/m);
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

/** What Better Auth answers the Mac app's request for a device code. */
const deviceCode = compile(
  obj(
    {
      device_code: str(),
      user_code: str(),
      verification_uri_complete: str(),
    },
    { open: true }
  )
);

/** What the Mac app's polling gets: a session token, or why not yet. */
const deviceToken = compile(obj({ access_token: str() }, { open: true }));

const deviceRefusal = compile(obj({ error: str() }, { open: true }));

/** A POST of JSON, as the Mac app sends it: no cookie and no Origin. */
const post = async (
  pathname: string,
  body: Readonly<Record<string, string>>,
  headers: Record<string, string> = {}
) =>
  await mf.dispatchFetch(`${URL_}${pathname}`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const MAC = { client_id: "imp-mac" };
const GRANT = "urn:ietf:params:oauth:grant-type:device_code";

test("the Mac app signs in by a code the person allows at /mac, and its session reaches their Imp", async () => {
  const asked = await post("/api/auth/device/code", MAC);

  assert.equal(asked.status, 200);

  const code: unknown = await asked.json();

  assert.ok(deviceCode.check(code));

  const page = new URL(code.verification_uri_complete);

  assert.equal(page.origin, URL_);
  assert.equal(page.pathname, "/mac");
  assert.equal(page.searchParams.get("user_code"), code.user_code);

  const poll = async () =>
    await post("/api/auth/device/token", {
      ...MAC,
      grant_type: GRANT,
      device_code: code.device_code,
    });

  const pending: unknown = await (await poll()).json();

  assert.ok(deviceRefusal.check(pending));
  assert.equal(pending.error, "authorization_pending");

  // Someone not signed in is asked to sign in first; someone signed in is asked to allow the Mac. Neither page
  // carries the code: its script reads it from the address.
  const anonymous = await (
    await get(`/mac?user_code=${code.user_code}`)
  ).text();

  assert.match(anonymous, /Sign in with Google/);
  assert.ok(!anonymous.includes(code.user_code));

  const ada = await signedIn("ada-mac", "ada.mac@example.com");

  assert.match(await (await get("/mac", ada)).text(), /Allow your Mac\?/);

  // As the page's Allow does: claim the code, then allow it.
  await (
    await get(`/api/auth/device?user_code=${code.user_code}`, ada)
  ).body?.cancel();

  const allowed = await post(
    "/api/auth/device/approve",
    { userCode: code.user_code },
    { ...ada, origin: URL_ }
  );

  assert.equal(allowed.status, 200);
  await allowed.body?.cancel();

  // Better Auth asks for its interval between polls.
  await new Promise((resolve) => {
    setTimeout(resolve, 5100);
  });

  const token: unknown = await (await poll()).json();

  assert.ok(deviceToken.check(token));
  assert.notEqual(token.access_token, "token-ada-mac");

  const me = await get("/api/me", {
    authorization: `Bearer ${token.access_token}`,
  });

  assert.deepEqual(await me.json(), { account: "ada-mac" });

  // The code is spent.
  const again: unknown = await (await poll()).json();

  assert.ok(deviceRefusal.check(again));
});

test("a device code is for the Mac app alone", async () => {
  const refused = await post("/api/auth/device/code", {
    client_id: "someone-else",
  });

  assert.equal(refused.status, 400);
  await refused.body?.cancel();
});

test("a code the person refuses gives the Mac app no session", async () => {
  const code: unknown = await (await post("/api/auth/device/code", MAC)).json();

  assert.ok(deviceCode.check(code));

  const grace = await signedIn("grace-mac", "grace.mac@example.com");

  await (
    await get(`/api/auth/device?user_code=${code.user_code}`, grace)
  ).body?.cancel();

  const refused = await post(
    "/api/auth/device/deny",
    { userCode: code.user_code },
    { ...grace, origin: URL_ }
  );

  assert.equal(refused.status, 200);
  await refused.body?.cancel();

  const answer: unknown = await (
    await post("/api/auth/device/token", {
      ...MAC,
      grant_type: GRANT,
      device_code: code.device_code,
    })
  ).json();

  assert.ok(deviceRefusal.check(answer));
  assert.equal(answer.error, "access_denied");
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

const call = async (
  name: string,
  args: readonly unknown[],
  headers: Record<string, string>
) => {
  const response = await mf.dispatchFetch(`${URL_}/api/call/${name}`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(args),
  });

  return await response.json();
};

/** The first answer a live stream sends that `wanted` takes, read as the shell reads it. */
async function liveUntil(
  source: string,
  headers: Record<string, string>,
  wanted: (answer: string) => boolean
) {
  const response = await get(`/api/live/${source}`, headers);

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /text\/event-stream/
  );

  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined =
    response.body?.getReader();

  const decoder = new TextDecoder();
  let written = "";

  assert.ok(reader);

  try {
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- a stream is read one chunk at a time
      const { value, done } = await reader.read();

      assert.ok(
        !done,
        `the ${source} stream ended before the answer: ${written}`
      );
      written += decoder.decode(value, { stream: true });

      const found = [...written.matchAll(/^data: (.*)$/gm)]
        .map((match) => match[1] ?? "")
        .find(wanted);

      if (found !== undefined) {
        return found;
      }
    }
  } finally {
    await reader.cancel();
  }
}

test("a person connects their own key, and their imp answers in the chat; nobody else's chat shows it", async () => {
  const ada = await signedIn("ada-chat", "ada.chat@example.com");
  const grace = await signedIn("grace-chat", "grace.chat@example.com");
  const address = model.address();

  assert.ok(listening.check(address));

  const baseUrl = `http://127.0.0.1:${String(address.port)}/v1`;

  assert.deepEqual(await call("chatSend", ["Hi"], ada), {
    ok: false,
    error: "Sign in first.",
  });
  assert.deepEqual(await call("accountSignIn", [], ada), {
    ok: true,
    error: "",
  });
  assert.match(
    await liveUntil("account", ada, (answer) => answer.includes("failed")),
    /connects to a model with an API key/
  );
  assert.deepEqual(await call("accountUseKey", [baseUrl, "sk-ada", "m"], ada), {
    ok: true,
    error: "",
  });
  assert.deepEqual(await call("chatSend", ["What can you do?"], ada), {
    ok: true,
    error: "",
  });

  const chat = await liveUntil(
    "chat",
    ada,
    (answer) => answer.includes(REPLY) && answer.includes('"busy":false')
  );

  assert.match(chat, /What can you do\?/);
  assert.match(asked.at(-1) ?? "", /What can you do\?/);

  const graces = await liveUntil("chat", grace, () => true);

  assert.doesNotMatch(graces, /What can you do|Hello from/);
  assert.match(
    await liveUntil("account", grace, () => true),
    /"status":"signedOut".*"edition":"cloud"/
  );
});

test("the imp remembers what a person tells it, Settings lists it for them alone, and they can forget it", async () => {
  const ada = await signedIn("ada-memory", "ada.memory@example.com");
  const grace = await signedIn("grace-memory", "grace.memory@example.com");
  const address = model.address();

  assert.ok(listening.check(address));
  await call(
    "accountUseKey",
    [`http://127.0.0.1:${String(address.port)}/v1`, "sk-ada", "m"],
    ada
  );
  assert.deepEqual(await call("chatSend", [REMEMBER], ada), {
    ok: true,
    error: "",
  });
  assert.match(
    await liveUntil("account", ada, (answer) =>
      answer.includes("Likes green tea")
    ),
    /"title":"You"/
  );
  assert.match(
    await liveUntil(
      "chat",
      ada,
      (answer) => answer.includes('"busy":false') && answer.includes(REPLY)
    ),
    /Remembered 1 new fact/
  );
  assert.doesNotMatch(
    await liveUntil("account", grace, () => true),
    /green tea/
  );
  assert.deepEqual(
    await call("memoryForget", ["user", "Likes green tea"], ada),
    { ok: true, error: "" }
  );
  assert.doesNotMatch(await liveUntil("account", ada, () => true), /green tea/);
});

test("a new Imp has Todos, which keeps each person's todos in their own Imp", async () => {
  const ada = await signedIn("ada-todos", "ada.todos@example.com");
  const grace = await signedIn("grace-todos", "grace.todos@example.com");
  const done = { ok: true, error: "" };

  assert.match(await liveUntil("apps", ada, () => true), /"id":"todos"/);
  assert.equal(await liveUntil("todosList", ada, () => true), "[]");
  assert.deepEqual(await call("todosAdd", ["Pack camera"], ada), done);
  assert.deepEqual(await call("todosAdd", ["  "], ada), {
    ok: false,
    error: "A todo needs a title.",
  });
  assert.match(
    await liveUntil("todosList", ada, (answer) => answer.includes("Pack")),
    /"title":"Pack camera","done":false/
  );
  assert.deepEqual(await call("todosSetDone", ["1", true], ada), done);
  assert.match(
    await liveUntil("todosList", ada, (answer) => answer.includes("true")),
    /"done":true/
  );
  assert.equal(await liveUntil("todosList", grace, () => true), "[]");
});
