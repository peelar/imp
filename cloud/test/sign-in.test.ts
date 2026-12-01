// Signing in from outside the cloud's own page: the Mac app by a device code the person allows at /mac, and a person's
// Imp signing in to ChatGPT with Sign in with ChatGPT, with OpenAI's side answered by `outside` (cloud.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, obj, str } from "@earendil-works/pi-schema";
import type { Json } from "../../sdk/app.ts";
import {
  call,
  get,
  liveUntil,
  outside,
  post,
  REPLY,
  sessionCookie,
  signedIn,
  URL_,
} from "./cloud.ts";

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

  const poll = async (deviceCodeOf: string) =>
    await post("/api/auth/device/token", {
      ...MAC,
      grant_type: GRANT,
      device_code: deviceCodeOf,
    });

  // A code nobody allowed yet keeps the Mac app waiting. Better Auth answers a code's next poll only after its
  // interval (5 seconds), as the Mac app polls; so this waiting is a second code's, and the allowed one's first poll
  // comes once it is allowed.
  const waiting: unknown = await (
    await post("/api/auth/device/code", MAC)
  ).json();

  assert.ok(deviceCode.check(waiting));

  const pending: unknown = await (await poll(waiting.device_code)).json();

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

  const token: unknown = await (await poll(code.device_code)).json();

  assert.ok(deviceToken.check(token));
  assert.notEqual(token.access_token, "token-ada-mac");

  const me = await get("/api/me", {
    authorization: `Bearer ${token.access_token}`,
  });

  assert.deepEqual(await me.json(), { account: "ada-mac" });

  // The code is spent.
  const again: unknown = await (await poll(code.device_code)).json();

  assert.ok(deviceRefusal.check(again));
});

test("Log out ends the session, the Mac app's token and a browser's cookie alike", async () => {
  // The Mac app's main process logs out with its token alone, and sends no origin.
  const mac = await signedIn("lin-out", "lin.out@example.com");

  assert.equal((await get("/api/me", mac)).status, 200);

  const macOut = await post("/api/auth/sign-out", {}, mac);

  assert.equal(macOut.status, 200);
  await macOut.body?.cancel();
  assert.equal((await get("/api/me", mac)).status, 401);

  // A browser logs out from the cloud's own page, with its cookie, and the answer clears that cookie.
  await signedIn("kai-out", "kai.out@example.com");

  const browser = { cookie: await sessionCookie("kai-out") };

  assert.equal((await get("/api/me", browser)).status, 200);

  const browserOut = await post(
    "/api/auth/sign-out",
    {},
    { ...browser, origin: URL_ }
  );

  assert.equal(browserOut.status, 200);
  await browserOut.body?.cancel();
  assert.ok(
    browserOut.headers
      .getSetCookie()
      .some((cookie) =>
        /^__Secure-better-auth\.session_token=;.*Max-Age=0/i.test(cookie)
      )
  );
  assert.equal((await get("/api/me", browser)).status, 401);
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

/** Text as a JWT's part carries it. */
const base64url = (text: string) =>
  btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/** An access token as Sign in with ChatGPT issues it: a JWT whose claims name the person and their plan. */
const chatgptToken = (email: string) =>
  [
    JSON.stringify({ alg: "none" }),
    JSON.stringify({
      "https://api.openai.com/auth": {
        chatgpt_account_id: "account-1",
        chatgpt_plan_type: "pro",
      },
      "https://api.openai.com/profile": { email },
    }),
    "signature",
  ]
    .map(base64url)
    .join(".");

/** One event of a streamed answer from OpenAI's Responses API, by its type and the fields it carries. */
const responseEvent = (type: string, fields: Readonly<Record<string, Json>>) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;

/**
 * OpenAI as a Sign in with ChatGPT and an answer reach it: the tokens for the code the browser came back with, and an
 * answer of REPLY streamed from the Responses API.
 */
function chatgptAnswers(email: string) {
  outside
    .get("https://auth.openai.com")
    .intercept({ path: "/api/accounts/oauth/token", method: "POST" })
    .reply(200, {
      access_token: chatgptToken(email),
      refresh_token: "refresh-1",
      id_token: "id-1",
      scope:
        "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
      expires_in: 3600,
    });

  const message = {
    type: "message",
    id: "message-1",
    role: "assistant",
    status: "completed",
    content: [{ type: "output_text", text: REPLY, annotations: [] }],
  };

  outside
    .get("https://api.openai.com")
    .intercept({ path: "/v1/responses", method: "POST" })
    .reply(
      200,
      [
        responseEvent("response.created", {
          response: { id: "response-1", status: "in_progress" },
        }),
        responseEvent("response.output_item.added", {
          output_index: 0,
          item: { ...message, status: "in_progress", content: [] },
        }),
        responseEvent("response.content_part.added", {
          output_index: 0,
          content_index: 0,
          part: { type: "output_text", text: "", annotations: [] },
        }),
        responseEvent("response.output_text.delta", {
          output_index: 0,
          content_index: 0,
          delta: REPLY,
        }),
        responseEvent("response.output_item.done", {
          output_index: 0,
          item: message,
        }),
        responseEvent("response.completed", {
          response: {
            id: "response-1",
            status: "completed",
            output: [message],
            usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
          },
        }),
      ].join(""),
      { headers: { "content-type": "text/event-stream" } }
    );
}

test("a person signs in with ChatGPT and pastes where the browser landed, and their imp answers on it", async () => {
  const linus = await signedIn("linus-chatgpt", "linus.chatgpt@example.com");

  chatgptAnswers("linus@example.com");
  assert.deepEqual(await call("accountSignIn", [], linus), {
    ok: true,
    error: "",
  });

  const waiting = await liveUntil("account", linus, (answer) =>
    answer.includes('"status":"waiting"')
  );

  const page = new URL(
    /"url":"([^"]+)"/.exec(waiting)?.[1] ?? "https://invalid"
  );

  assert.equal(
    page.origin + page.pathname,
    "https://auth.openai.com/api/accounts/authorize"
  );
  assert.equal(page.searchParams.get("agent_name_hint"), "Imp");
  assert.match(
    page.searchParams.get("ext_agent_host_id") ?? "",
    /^urn:uuid:[0-9a-f-]{36}$/
  );

  // The browser's callback can't reach the object, so the person pastes where OpenAI sent it.
  const landed = `http://127.0.0.1:1455/auth/callback?code=code-1&state=${page.searchParams.get("state") ?? ""}&client_id=issued-1`;

  assert.deepEqual(await call("accountFinishSignIn", [landed], linus), {
    ok: true,
    error: "",
  });

  const signedInAnswer = await liveUntil("account", linus, (answer) =>
    answer.includes('"status":"signedIn"')
  );

  assert.match(signedInAnswer, /"kind":"chatgpt"/);
  assert.match(signedInAnswer, /"email":"linus@example.com","plan":"pro"/);
  // Who signed in to Imp, apart from whose ChatGPT account the imp thinks with.
  assert.match(signedInAnswer, /"signedInAs":"linus\.chatgpt@example\.com"/);

  assert.deepEqual(await call("chatSend", ["What can you do?"], linus), {
    ok: true,
    error: "",
  });
  assert.match(
    await liveUntil(
      "chat",
      linus,
      (answer) => answer.includes('"busy":false') && answer.includes(REPLY)
    ),
    /Hello from your own model/
  );
});
