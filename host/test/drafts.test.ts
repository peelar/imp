// Drafts of an app's data (src/apps/changes.ts), with the data-drafts flag on: the imp's writes with `propose` land in
// a draft, which the account answers row by row with the imp's reasons, and nothing is live until the person saves.
// Save checks each row against what the draft started from, so a row the person changed meanwhile stays in the draft,
// marked, until they save it again; Revert takes one row out, and the draft goes once it changes nothing.
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Json } from "../../sdk/app.ts";
import {
  call,
  dataDir,
  done,
  isRow,
  rows,
  startTestHost,
  stopTestHost,
  textOf,
  toolRow,
  until,
  vaultReady,
} from "./harness.ts";

before(async () => {
  writeFileSync(
    path.join(dataDir, "flags.json"),
    JSON.stringify({ "data-drafts": true })
  );
  await startTestHost();
  await vaultReady();
  assert.deepEqual(await call("accountSignIn", []), done);
  await until("account", (answer) =>
    isRow(answer) && answer.status === "signedIn" ? answer : undefined
  );
  assert.deepEqual(await call("appsInstall", ["todos"]), done);
});

after(async () => {
  await stopTestHost();
  rmSync(dataDir, { recursive: true, force: true });
});

/** The todos' titles, live, once `accept` takes them. */
const todosUntil = async (accept: (titles: string[]) => boolean) =>
  await until("todosList", (answer) => {
    const titles = rows(answer).map((row) => textOf(row.title));

    return accept(titles) ? titles : undefined;
  });

/** The todos app's draft as the account answers it, once `accept` takes its changes. */
const draftUntil = async (accept: (changes: Json[]) => boolean) =>
  await until("account", (answer) => {
    const drafts =
      isRow(answer) && Array.isArray(answer.drafts) ? answer.drafts : [];

    const todos = drafts.find((draft) => isRow(draft) && draft.app === "todos");

    const changes =
      isRow(todos) && Array.isArray(todos.changes) ? todos.changes : [];

    return accept(changes) ? rows(changes) : undefined;
  });

const propose = async (action: string, args: string, reason: string) => {
  const row = await toolRow(`propose: todos | ${action} | ${args} | ${reason}`);

  assert.equal(row.failed, false, JSON.stringify(row.text));
};

test("the imp's proposed writes wait in a draft, each row with its reason, and save only rows unchanged since", async () => {
  assert.deepEqual(await call("todosAdd", ["Book train"]), done);
  assert.deepEqual(await call("todosAdd", ["Call the vet"]), done);
  await todosUntil((titles) => titles.length === 2);

  await propose(
    "rename",
    "{'id':'1','title':'Book train to Kraków'}",
    "The trip is to Kraków."
  );
  await propose(
    "add",
    "{'title':'Pack camera'}",
    "From Friday's packing list."
  );
  await propose("remove", "{'id':'2'}", "The vet was called on Monday.");

  // Nothing is live yet.
  assert.deepEqual(await todosUntil(() => true), [
    "Book train",
    "Call the vet",
  ]);

  const changes = await draftUntil((all) => all.length === 3);
  const byKey = new Map(changes.map((change) => [textOf(change.key), change]));

  assert.equal(byKey.get("todos:1")?.kind, "changed");
  assert.equal(byKey.get("todos:1")?.reason, "The trip is to Kraków.");
  assert.equal(byKey.get("todos:3")?.kind, "added");
  assert.equal(byKey.get("todos:3")?.reason, "From Friday's packing list.");
  assert.equal(byKey.get("todos:2")?.kind, "removed");

  // The person renames the first todo while the draft waits: its change is no longer safe to save as it is.
  assert.deepEqual(
    await call("todosRename", ["1", "Book the night train"]),
    done
  );

  const saved = await call("appsChangesSave", ["todos", ""]);

  assert.equal(isRow(saved.body) && saved.body.ok, false);
  assert.match(
    isRow(saved.body) ? textOf(saved.body.error) : "",
    /1 row changed in the app since/
  );
  assert.deepEqual(
    await todosUntil((titles) => titles.includes("Pack camera")),
    ["Book the night train", "Pack camera"]
  );

  const left = await draftUntil(
    (all) => all.length === 1 && isRow(all[0]) && all[0].changedSince === true
  );

  assert.equal(left[0]?.key, "todos:1");
  assert.deepEqual(
    isRow(left[0]?.before) ? left[0].before.title : undefined,
    "Book the night train"
  );

  // Seen again, it saves, and the draft is gone.
  assert.deepEqual(await call("appsChangesSave", ["todos", ""]), done);
  assert.deepEqual(
    await todosUntil((titles) => titles.includes("Book train to Kraków")),
    ["Book train to Kraków", "Pack camera"]
  );
  await draftUntil((all) => all.length === 0);
});

test("Revert takes a row out of the draft, and a draft that changes nothing goes", async () => {
  await propose("add", "{'title':'Renew passport'}", "It expires in March.");

  const [change] = await draftUntil((all) => all.length === 1);

  assert.deepEqual(
    await call("appsChangesRevert", ["todos", textOf(change?.key)]),
    done
  );
  await draftUntil((all) => all.length === 0);
  assert.ok(!(await todosUntil(() => true)).includes("Renew passport"));
});
