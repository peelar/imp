// Who may create an account while Imp's cloud is invite-only. Google's callback can't run here, so this checks the
// list the sign-up hook asks (src/auth.ts), as it is written in INVITED_EMAILS.
import assert from "node:assert/strict";
import { test } from "node:test";
import { invited } from "../src/auth.ts";

test("the invite list matches a whole email, whatever its case and the spaces around it", () => {
  const list = " ada@example.com ,Grace@Example.com,, ";

  assert.equal(invited(list, "ADA@example.com"), true);
  assert.equal(invited(list, "grace@example.com "), true);
  assert.equal(invited(list, "ada@example.co"), false);
  assert.equal(invited(list, "da@example.com"), false);
  assert.equal(invited(list, ""), false);
  assert.equal(invited("", "ada@example.com"), false);
});
