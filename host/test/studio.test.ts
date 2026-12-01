// The studio, as the client uses it: the agent writes an app and previews it as a draft, and the person saves,
// discards and undoes it, on their data. harness.ts starts the host these tests talk to. Run: pnpm test
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Json } from "../../sdk/app.ts";
import {
  base,
  call,
  dataDir,
  done,
  first,
  isRow,
  refused,
  repo,
  rows,
  screenOf,
  startTestHost,
  stopTestHost,
  textOf,
  toolRow,
  until,
  vaultReady,
} from "./harness.ts";

before(async () => {
  await startTestHost();
  await vaultReady();
  assert.deepEqual(await call("accountSignIn", []), done);
  await until("account", (answer) =>
    isRow(answer) && answer.status === "signedIn" ? answer : undefined
  );
  // The onboarding installs GitHub, and the app directory Todos.
  assert.deepEqual(await call("appsInstall", ["github"]), done);
  assert.deepEqual(await call("appsInstall", ["todos"]), done);
});

after(async () => {
  await stopTestHost();
  rmSync(dataDir, { recursive: true, force: true });
});

const starter = readFileSync(
  path.join(repo, "host", "src", "studio", "guide", "starter", "server.ts"),
  "utf-8"
);

/** A change to the starter's server.ts that keeps its migrations: the notes read in capitals. */
const capitals = ["row.text }", "row.text.toUpperCase() }"] as const;

const ready = (data: string) =>
  `The preview is ready: the user sees Notes in its tab, on ${data}, with Save and Discard. Tell them what to try; only they can save.`;

/** The notes app's folder in the agent's workspace, a directory on this machine: app_code says where it wrote it. */
let notesDir = "";
let previews = 0;

const inNotes = (name: string) =>
  readFileSync(path.join(notesDir, name), "utf-8");

/** Writes the starter's server.ts with one change into the workspace and has the agent preview it. */
async function preview(from: string, to: string) {
  const changed = starter.replace(from, to);

  assert.notEqual(changed, starter);
  writeFileSync(path.join(notesDir, "server.ts"), changed);
  previews += 1;

  return await toolRow(`Please preview app: notes (change ${previews})`);
}

/** The notes app as the shell shows it: whether it is a draft, what Undo does, and the texts its read answers. */
const notes = async () => {
  const app = rows(await first("apps")).find(({ id }) => id === "notes");
  const texts = rows(await first("notesNotes")).map((note) => note.text);

  return { draft: app?.draft, undo: app?.undo, texts };
};

const draft = (...texts: string[]) => ({ draft: true, undo: "", texts });

const saved = (undo: string, ...texts: string[]) => ({
  draft: false,
  undo,
  texts,
});

test("app_code writes a starter into the agent's workspace, and preview_app shows it as a draft on empty data", async () => {
  const wrote = await toolRow("Please write app code: notes");

  assert.equal(wrote.title, "Opened an app's code");
  notesDir =
    /Wrote (\S+\/apps\/notes)\/ \(a starter app \(a list of notes\)/.exec(
      JSON.stringify(wrote.text)
    )?.[1] ?? "";
  assert.equal(inNotes("server.ts"), starter);
  assert.match(inNotes("app.json"), /"id": "notes",\n {2}"name": "Notes"/);
  assert.ok(existsSync(path.join(notesDir, "..", "GUIDE.md")));
  assert.ok(existsSync(path.join(notesDir, "..", "sdk.ts")));
  assert.deepEqual(await toolRow("Please preview app: notes"), {
    title: "Built a preview",
    text: ready("empty data (the app is new)"),
    failed: false,
  });
  assert.deepEqual(await notes(), draft());
  assert.deepEqual(await call("notesAddNote", ["Draft only"]), done);
  assert.deepEqual(await notes(), draft("Draft only"));
  // The shell loads the draft's screen by the version its list names: a script the frame runs, kept for good.
  const shown = rows(await first("apps")).find(({ id }) => id === "notes");

  const screen = await fetch(
    `${base}/api/screen/notes?v=${textOf(shown?.screen)}`
  );

  assert.equal(
    shown?.screen,
    screenOf(inNotes("app.tsx")),
    "the draft's screen"
  );
  assert.equal(screen.status, 200);
  assert.match(screen.headers.get("content-type") ?? "", /javascript/);
  assert.match(screen.headers.get("cache-control") ?? "", /immutable/);
  assert.match(await screen.text(), /__impScreen/);
  // Another version is asked again; an app nobody has, never.
  assert.match(
    (await fetch(`${base}/api/screen/notes?v=0`)).headers.get(
      "cache-control"
    ) ?? "",
    /no-cache/
  );
  assert.equal((await fetch(`${base}/api/screen/nothing`)).status, 404);
});

test("preview_app refuses a screen that imports what the frame has not, or uses an operation server.ts has not", async () => {
  const screen = inNotes("app.tsx");

  const refusal = async (from: string, to: string) => {
    const changed = screen.replace(from, to);

    assert.notEqual(changed, screen);
    writeFileSync(path.join(notesDir, "app.tsx"), changed);
    previews += 1;

    const row = await toolRow(`Please preview app: notes (change ${previews})`);

    assert.equal(row.failed, true);

    return JSON.stringify(row.text);
  };

  assert.match(
    await refusal(
      'from "react";',
      'from "react";\nimport fs from "node:fs";\nvoid fs;'
    ),
    /apps\/notes\/app\.tsx:\d+:\d+: app\.tsx imports \\"node:fs\\", but a screen may import only from/
  );
  assert.match(
    await refusal('useWrite("addNote")', 'useWrite("addNotes")'),
    /addNotes/
  );
  assert.match(
    await refusal('useRead<Note[]>("notes")', 'useRead<Note[]>("addNote")'),
    /addNote/
  );
  writeFileSync(path.join(notesDir, "app.tsx"), screen);
});

test("app_code writes the recipes beside a new app, and each previews as the imp copies it", async () => {
  const recipes = path.join(notesDir, "..", "recipes");
  const ids = readdirSync(recipes);

  assert.ok(ids.length >= 8, `the recipes: ${ids.join(", ")}`);

  for (const id of ids) {
    // As the guide asks: app_code for the new app, then the recipe copied over its starter.
    // oxlint-disable-next-line no-await-in-loop -- the agent works through one tool call at a time.
    assert.equal((await toolRow(`Please write app code: ${id}`)).failed, false);

    const folder = path.join(notesDir, "..", id);

    for (const name of ["app.json", "app.tsx", "server.ts", "app.css"]) {
      const from = path.join(recipes, id, name);

      writeFileSync(
        path.join(folder, name),
        existsSync(from) ? readFileSync(from, "utf-8") : ""
      );
    }

    // oxlint-disable-next-line no-await-in-loop -- as above.
    const shown = await toolRow(`Please preview app: ${id}`);

    assert.equal(shown.failed, false, `${id}: ${JSON.stringify(shown.text)}`);
    assert.match(JSON.stringify(shown.text), /The preview is ready/);
    // oxlint-disable-next-line no-await-in-loop -- as above.
    assert.deepEqual(await call("appsDiscard", [id]), done);
  }
});

test("only a draft is saved or discarded and only a save undone; Save makes the draft the app, on the person's data", async () => {
  const refusals = await Promise.all(
    [
      ["appsUndo", "notes"],
      ["appsSave", "todos"],
      ["appsDiscard", "todos"],
      ["appsUndo", "todos"],
    ].map(async ([source = "", app = ""]) => await call(source, [app]))
  );

  assert.deepEqual(refusals, [
    refused("Save or discard the preview first."),
    refused("The todos app has no preview to save."),
    refused("The todos app has no preview to discard."),
    refused("The todos app has no save to undo."),
  ]);
  assert.deepEqual(await call("appsSave", ["notes"]), done);
  // What was tried in the draft went with it. Undoing the save that made the app would remove the app.
  assert.deepEqual(await notes(), saved("remove"));
  // The save is a version of the apps' code the backup keeps, after GitHub's and Todos' installs.
  await until("account", (answer) =>
    isRow(answer) && isRow(answer.backup) && answer.backup.versions === 3
      ? answer
      : undefined
  );
  assert.deepEqual(await call("notesAddNote", ["Kept"]), done);
});

test("a change previews on a copy of the data, the next preview keeps the draft's entries, and Undo brings back the version before", async () => {
  const shown = await preview(...capitals);

  assert.equal(shown.text, ready("a copy of the user's data"));
  assert.deepEqual(await call("notesAddNote", ["Draft only"]), done);
  assert.deepEqual(await notes(), draft("KEPT", "DRAFT ONLY"));
  await preview("row.text }", 'row.text + "!" }');
  assert.deepEqual(await notes(), draft("Kept!", "Draft only!"));

  // A version saved over more than 48 hours ago goes with the next save, unless it is the newest.
  const history = path.join(dataDir, "code", "notes", "history");

  mkdirSync(path.join(history, "1000"));
  assert.deepEqual(await call("appsSave", ["notes"]), done);
  assert.equal(readdirSync(history).length, 2);
  assert.ok(!existsSync(path.join(history, "1000")));
  // The data's structure did not change, so Undo keeps the data.
  assert.deepEqual(await notes(), saved("keep", "Kept!"));
  assert.deepEqual(await call("notesAddNote", ["Later"]), done);
  assert.deepEqual(await call("appsUndo", ["notes"]), done);
  assert.deepEqual(await notes(), saved("remove", "Kept", "Later"));
});

test("a saved migration cannot change; a new one is saved, and undoing that save restores the data from before it", async () => {
  const changed = await preview("text TEXT NOT NULL", "text TEXT");

  assert.equal(changed.failed, true);
  assert.match(
    JSON.stringify(changed.text),
    /Migration 1 in server\.ts differs/
  );
  assert.deepEqual(await notes(), saved("remove", "Kept", "Later"));
  await preview('NOT NULL)"]', 'NOT NULL)", "CREATE TABLE tags (name TEXT)"]');
  assert.deepEqual(await call("appsSave", ["notes"]), done);
  assert.deepEqual(await call("notesAddNote", ["After"]), done);
  assert.deepEqual(await notes(), saved("data", "Kept", "Later", "After"));
  assert.deepEqual(await call("appsUndo", ["notes"]), done);
  assert.deepEqual(await notes(), saved("remove", "Kept", "Later"));
});

test("a host started again has the saved app, its draft and its screen; Discard drops the draft, and Undo the app the save made", async () => {
  await preview(...capitals);

  const screen = (answer: Json) =>
    rows(answer).find(({ id }) => id === "notes")?.screen;

  const before = screen(await first("apps"));

  await startTestHost();
  // The draft's screen is the same version after the restart, and builds again on the first ask.
  assert.equal(screen(await first("apps")), before);
  assert.equal(
    (await fetch(`${base}/api/screen/notes?v=${textOf(before)}`)).status,
    200
  );
  assert.deepEqual(await notes(), draft("KEPT", "LATER"));
  assert.deepEqual(await call("appsDiscard", ["notes"]), done);
  assert.deepEqual(await notes(), saved("remove", "Kept", "Later"));
  assert.deepEqual(await call("appsUndo", ["notes"]), done);
  // The apps from before are left: GitHub and Todos.
  assert.equal(rows(await first("apps")).length, 2);
  assert.equal((await fetch(`${base}/api/live/notesNotes`)).status, 404);
  assert.ok(!existsSync(path.join(dataDir, "code", "notes")));
});
