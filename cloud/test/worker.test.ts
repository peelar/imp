// The cloud Worker's doors and its people: the landing page and installer anyone gets, Google's sign-in, each person
// reaching only their own Imp, and what that Imp does on their key (chat, memory, Todos). The Worker runs in Miniflare
// (cloud.ts); signing the Mac app and ChatGPT in are sign-in.test.ts's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, obj, str } from "@earendil-works/pi-schema";
import {
  asked,
  call,
  get,
  listening,
  liveUntil,
  model,
  REMEMBER,
  REPLY,
  sessionCookie,
  signedIn,
  URL_,
  worker,
} from "./cloud.ts";

/** What Better Auth answers a social sign-in with: where to send the browser. */
const signInAnswer = compile(obj({ url: str() }, { open: true }));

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
  const response = await worker().dispatchFetch(
    `${URL_}/api/auth/sign-in/social`,
    {
      method: "POST",
      headers: { "content-type": "application/json", origin: URL_ },
      body: JSON.stringify({ provider: "google", callbackURL: "/" }),
    }
  );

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

test("a browser's session is read from D1 once, then from its signed cookie for five minutes", async () => {
  await signedIn("hedy", "hedy@example.com");

  const token = await sessionCookie("hedy");
  const first = await get("/api/me", { cookie: token });

  assert.equal(first.status, 200);
  await first.body?.cancel();

  const kept = first.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith("__Secure-better-auth.session_data="))
    ?.split(";")[0];

  assert.ok(
    kept,
    "the Worker hands the browser the signed copy of its session"
  );

  // The session ends in D1: only the signed copy can still let the browser in.
  const db = await worker().getD1Database("DB");

  await db
    .prepare('DELETE FROM "session" WHERE "userId" = ?')
    .bind("hedy")
    .run();

  const cached = await get("/api/me", { cookie: `${token}; ${kept}` });

  assert.equal(cached.status, 200);
  assert.deepEqual(await cached.json(), { account: "hedy" });

  const asked = await get("/api/me", { cookie: token });

  assert.equal(asked.status, 401);
  await asked.body?.cancel();
});

test("an Imp object refuses an account that isn't its owner's", async () => {
  await signedIn("linus", "linus@example.com");

  const namespace = await worker().getDurableObjectNamespace("IMP");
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

test("the shell's pages come from index.html, and each installed app's screen from the person's Imp", async () => {
  const ada = await signedIn("ada-screens", "ada.screens@example.com");

  const page = await get("/apps/todos", ada);

  assert.equal(page.status, 200);
  assert.equal(
    page.redirected,
    false,
    "a page of the shell stays at its own address"
  );
  assert.match(await page.text(), /<div id="root">/);

  const missing = await get("/build/gone-ABCDEFGH.js", ada);

  assert.equal(missing.status, 404);
  await missing.body?.cancel();

  const listed = await liveUntil("apps", ada, (answer) =>
    answer.includes('"screen":"')
  );

  const hash = /"id":"todos".*?"screen":"(\w+)"/.exec(listed)?.[1] ?? "";

  assert.notEqual(hash, "");

  const screen = await get(`/api/screen/todos?v=${hash}`, ada);

  assert.equal(screen.status, 200);
  assert.match(screen.headers.get("content-type") ?? "", /javascript/);
  assert.match(screen.headers.get("cache-control") ?? "", /immutable/);
  assert.match(await screen.text(), /__impScreen/);

  // GitHub ships, but the cloud doesn't install it yet: it has no screen here.
  const github = await get("/api/screen/github", ada);

  assert.equal(github.status, 404);
  await github.body?.cancel();
});

test("the page an app's screen runs in loads without a session, from a frame with no origin", async () => {
  const frame = await get("/frame.html");

  assert.equal(frame.status, 200);

  const html = await frame.text();
  const runtime = /src="(\/build\/runtime-\w+\.js)"/.exec(html)?.[1] ?? "";

  assert.notEqual(runtime, "");

  const script = await get(runtime, { origin: "null" });

  assert.equal(script.status, 200);
  assert.equal(script.headers.get("access-control-allow-origin"), "*");
  await script.body?.cancel();

  // The shell itself is still only for people signed in.
  const shell = await get("/index.html");

  assert.match(await shell.text(), /Sign in with Google/);
});
