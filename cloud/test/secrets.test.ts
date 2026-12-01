// A person's secrets in Imp's cloud: added and deleted in Settings, kept in their own Imp, and never sent back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { call, liveUntil, signedIn } from "./cloud.ts";

const VALUE = "sk-live-0123456789abcdef";

test("a key added in Settings is listed with its hosts, never its value, and only in its owner's Imp", async () => {
  const ada = await signedIn("ada-secrets", "ada.secrets@example.com");
  const grace = await signedIn("grace-secrets", "grace.secrets@example.com");

  assert.deepEqual(
    await call("secretsPut", ["openai", "openai", VALUE, "", "", "", ""], ada),
    { ok: true, error: "" }
  );

  const listed = await liveUntil("account", ada, (answer) =>
    answer.includes('"name":"openai"')
  );

  assert.match(listed, /api\.openai\.com/);
  assert.ok(!listed.includes(VALUE));

  // Grace's Imp has no secrets of Ada's.
  const other = await liveUntil("account", grace, (answer) =>
    answer.includes('"secrets":{')
  );

  assert.ok(!other.includes('"name":"openai"'));

  // Replacing with an empty value keeps the key; deleting removes it.
  assert.deepEqual(
    await call("secretsPut", ["openai", "openai", "", "", "", "", ""], ada),
    { ok: true, error: "" }
  );
  assert.deepEqual(await call("secretsDelete", ["openai"], ada), {
    ok: true,
    error: "",
  });
  assert.ok(
    !(
      await liveUntil("account", ada, (answer) =>
        answer.includes('"secrets":{')
      )
    ).includes('"name":"openai"')
  );
});
