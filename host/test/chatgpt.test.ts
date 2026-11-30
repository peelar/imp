// Signing in to ChatGPT when the browser is on another device than the host (a phone on the tailnet, or a host on a
// server): OpenAI's page sends the browser to a callback on its own 127.0.0.1, which the host never hears, so the
// person pastes that address into the shell. The test host's callback never comes here (scripts/test-host.ts).
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, before, test } from "node:test";
import type { Json } from "../../sdk/app.ts";
import {
  call,
  dataDir,
  done,
  isRow,
  refused,
  startTestHost,
  stopTestHost,
  until,
} from "./harness.ts";

/** The account's sign-in fields once it has this status. */
const withStatus = (wanted: string) => (answer: Json) => {
  const { status, url, error, email, plan, kind } = isRow(answer) ? answer : {};

  return status === wanted
    ? { status, url, error, email, plan, kind }
    : undefined;
};

before(async () => {
  process.env.TEST_SIGNIN_MS = String(10 * 60_000);
  await startTestHost();
});

after(async () => {
  await stopTestHost();
  delete process.env.TEST_SIGNIN_MS;
  rmSync(dataDir, { recursive: true, force: true });
});

test("finishing a sign-in nobody started is refused", async () => {
  assert.deepEqual(
    await call("accountFinishSignIn", [
      "http://127.0.0.1:1455/auth/callback?code=x",
    ]),
    refused("Start signing in to ChatGPT first.")
  );
});

test("an address that isn't OpenAI's callback fails the sign-in, which says why", async () => {
  const waiting = until("account", withStatus("waiting"));

  assert.deepEqual(await call("accountSignIn", []), done);
  await waiting;
  assert.deepEqual(await call("accountFinishSignIn", ["chatgpt.com"]), done);
  assert.equal(
    (await until("account", withStatus("failed")))?.error,
    "Paste the full callback URL from the browser"
  );
});

test("the address the browser landed on finishes the sign-in", async () => {
  const waiting = until("account", withStatus("waiting"));

  assert.deepEqual(await call("accountSignIn", []), done);
  assert.match(
    JSON.stringify((await waiting)?.url),
    /^"https:\/\/auth\.openai\.com\/api\/accounts\/authorize\?/
  );
  assert.deepEqual(
    await call("accountFinishSignIn", [
      "  http://127.0.0.1:1455/auth/callback?code=abc&state=s&client_id=c ",
    ]),
    done
  );
  assert.deepEqual(await until("account", withStatus("signedIn")), {
    status: "signedIn",
    url: "",
    error: "",
    email: "tester@example.com",
    plan: "plus",
    kind: "chatgpt",
  });
});
