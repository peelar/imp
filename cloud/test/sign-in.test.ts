// Signing in to the cloud from outside a browser: the Mac app by a device code the person allows at /mac, and a
// person's Imp signing in to ChatGPT by OpenAI's device code, with OpenAI's side answered by `outside` (cloud.ts).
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

/** Text as a JWT's part carries it. */
const base64url = (text: string) =>
  btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/** A ChatGPT access token as OpenAI's sign-in issues it: a JWT whose claims name the account, the person and the plan. */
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

/** One event of ChatGPT's streamed answer, by its type and the fields it carries. */
const codexEvent = (type: string, fields: Readonly<Record<string, Json>>) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;

/**
 * OpenAI as a ChatGPT sign-in and answer reach it: the device code, approved on the second poll, the tokens, and an
 * answer of REPLY streamed from ChatGPT's backend.
 */
function chatgptAnswers(email: string) {
  const auth = outside.get("https://auth.openai.com");

  auth
    .intercept({ path: "/api/accounts/deviceauth/usercode", method: "POST" })
    .reply(200, {
      device_auth_id: "device-1",
      user_code: "CHAT-1234",
      interval: "1",
    });
  auth
    .intercept({ path: "/api/accounts/deviceauth/token", method: "POST" })
    .reply(403, { error: { code: "deviceauth_authorization_pending" } });
  auth
    .intercept({ path: "/api/accounts/deviceauth/token", method: "POST" })
    .reply(200, { authorization_code: "code-1", code_verifier: "verifier-1" });
  auth.intercept({ path: "/oauth/token", method: "POST" }).reply(200, {
    access_token: chatgptToken(email),
    refresh_token: "refresh-1",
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
    .get("https://chatgpt.com")
    .intercept({ path: "/backend-api/codex/responses", method: "POST" })
    .reply(
      200,
      [
        codexEvent("response.created", {
          response: { id: "response-1", status: "in_progress" },
        }),
        codexEvent("response.output_item.added", {
          output_index: 0,
          item: { ...message, status: "in_progress", content: [] },
        }),
        codexEvent("response.content_part.added", {
          output_index: 0,
          content_index: 0,
          part: { type: "output_text", text: "", annotations: [] },
        }),
        codexEvent("response.output_text.delta", {
          output_index: 0,
          content_index: 0,
          delta: REPLY,
        }),
        codexEvent("response.output_item.done", {
          output_index: 0,
          item: message,
        }),
        codexEvent("response.completed", {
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

test("a person signs in with ChatGPT by a code, and their imp answers on it", async () => {
  const linus = await signedIn("linus-chatgpt", "linus.chatgpt@example.com");

  chatgptAnswers("linus@example.com");
  assert.deepEqual(await call("accountSignIn", [], linus), {
    ok: true,
    error: "",
  });
  assert.match(
    await liveUntil("account", linus, (answer) => answer.includes("CHAT-1234")),
    /"status":"waiting".*"url":"https:\/\/auth\.openai\.com\/codex\/device"/
  );

  const signedInAnswer = await liveUntil("account", linus, (answer) =>
    answer.includes('"status":"signedIn"')
  );

  assert.match(signedInAnswer, /"kind":"chatgpt"/);
  assert.match(signedInAnswer, /"email":"linus@example.com","plan":"pro"/);
  assert.match(signedInAnswer, /"edition":"cloud"/);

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
