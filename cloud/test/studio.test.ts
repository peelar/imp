// Building apps in Imp's cloud: the host's studio on a person's Imp object, in workerd as Cloudflare runs it. The imp's
// workspace is files kept in the object here (a real computer needs E2B, test/computer.test.ts); everything else is the
// cloud's own: each version in a facet, its data copied and kept for Undo with the facets' clone, and screens and
// server code built with the Worker's esbuild-wasm.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { after, before, test } from "node:test";
import {
  arr,
  bool,
  compile,
  nul,
  obj,
  str,
  type Validator,
} from "@earendil-works/pi-schema";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { COMPATIBILITY_DATE, COMPATIBILITY_FLAGS } from "../compatibility.ts";
import { compiledWasm, wasmModule } from "./wasm.ts";

const root = path.join(import.meta.dirname, "..");

/**
 * An Imp object with only its apps and studio, as parts.ts opens them, and RPC methods for the test: the studio's tools
 * as the imp calls them, the person's calls, an app's reads, and a restart.
 */
const WORKER = `
import { DurableObject } from "cloudflare:workers";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createRegistry } from "@earendil-works/pi-durable";
import { appCall, appSource, appsOn } from "../host/src/apps/apps.ts";
import { Topics } from "../host/src/live/live.ts";
import { appsSource } from "../host/src/studio/studio.ts";
import { cloudApps } from "./src/studio.ts";

const done = (value) => ({ ok: true, value });

export class Imp extends DurableObject {
  #open;

  #files() {
    const kv = this.ctx.storage.kv;

    return {
      readTextFile: async (file) => {
        const text = kv.get("ws:" + file);

        return text === undefined ? { ok: false, error: { message: "no such file " + file } } : done(text);
      },
      writeFile: async (file, content) => {
        kv.put("ws:" + file, String(content));

        return done(undefined);
      },
      createDir: async () => done(undefined),
    };
  }

  async #imp() {
    this.#open ??= (async () => {
      const topics = new Topics();
      const installed = await cloudApps({ ctx: this.ctx, loader: this.env.LOADER, topics });
      const registry = createRegistry();
      const built = installed.open({
        registry,
        files: () => this.#files(),
        workspace: () => "/w",
        context: BACKGROUND_CONTEXT,
        keyHosts: () => undefined,
        previewed: async () => {},
        // No client build here, so no pictures of a preview: the imp hears so after what the tool says.
        clientFile: async () => undefined,
        readShown: async (app, name, args) => await appsOn(installed.runtime).fromShell({ app, kind: "read", name, args }),
      });

      await built.studio.start();

      return { registry, built, apps: appsOn(installed.runtime), calls: new Map(built.calls) };
    })();

    return await this.#open;
  }

  async tool(name, args) {
    const { registry } = await this.#imp();
    const { tool } = registry.snapshot().tools().find((entry) => entry.tool.name === name);

    try {
      const result = await tool.execute(args, {}, BACKGROUND_CONTEXT);

      // What the tool says first, which the chat shows; a preview's pictures, or why there are none, come after it.
      return { failed: false, text: result.output[0]?.text ?? "" };
    } catch (error) {
      return { failed: true, text: error.message };
    }
  }

  read(file) {
    return this.ctx.storage.kv.get("ws:/w/apps/" + file);
  }

  write(file, content) {
    this.ctx.storage.kv.put("ws:/w/apps/" + file, content);
  }

  async call(name, args) {
    const imp = await this.#imp();

    return await (imp.calls.get(name) ?? appCall(imp.apps, name))(args);
  }

  async live(source) {
    const imp = await this.#imp();

    return source === "apps" ? await appsSource(imp.built.studio).load() : await appSource(imp.apps, source, []).load();
  }

  async screen(id) {
    return (await (await this.#imp()).built.studio.screen(id))?.code ?? "";
  }

  restart() {
    this.ctx.abort();
  }
}

export default {
  async fetch(request, env) {
    const method = new URL(request.url).pathname.slice(1);
    const imp = env.IMP.get(env.IMP.idFromName("ada"));
    const args = await request.json();

    if (method === "restart") {
      // The object stops under this call, which fails for it.
      await imp.restart().catch(() => {});

      return new Response("null");
    }

    return new Response(JSON.stringify((await imp[method](...args)) ?? null));
  },
};
`;

let mf: Miniflare;

const toolAnswer = compile(obj({ failed: bool(), text: str() }));
const reply = compile(obj({ ok: bool(), error: str() }));
const text = compile(str());

/** The apps as the shell lists them, and the notes app's notes, as far as these tests read them. */
const appRows = compile(
  arr(obj({ id: str(), draft: bool(), undo: str() }, { open: true }))
);

const noteRows = compile(arr(obj({ text: str() }, { open: true })));

/** What the Imp object answered `method` with, checked against `answer`. */
async function ask<T>(
  answer: Validator<T>,
  method: string,
  ...args: readonly (
    | string
    | readonly string[]
    | Readonly<Record<string, string>>
  )[]
): Promise<T> {
  const response = await mf.dispatchFetch(`http://imp.test/${method}`, {
    method: "POST",
    body: JSON.stringify(args),
  });

  const value: unknown = JSON.parse(await response.text());

  assert.ok(answer.check(value), `${method} answered ${JSON.stringify(value)}`);

  return value;
}

const nothing = compile(nul());

/** The person's Imp object, by what the test asks of it. */
const imp = async () => ({
  read: async (file: string) => await ask(text, "read", file),
  write: async (file: string, content: string) => {
    await ask(nothing, "write", file, content);
  },
  screen: async (id: string) => await ask(text, "screen", id),
  restart: async () => {
    await ask(nothing, "restart");
  },
  tool: async (name: string, args: Readonly<Record<string, string>>) =>
    await ask(toolAnswer, "tool", name, args),
  call: async (name: string, args: readonly string[]) =>
    await ask(reply, "call", name, args),
  apps: async () => await ask(appRows, "live", "apps"),
  notes: async () => await ask(noteRows, "live", "notesNotes"),
});

before(async () => {
  const bundle = await build({
    stdin: { contents: WORKER, resolveDir: root, loader: "js" },
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2024",
    conditions: ["workerd", "worker", "browser"],
    mainFields: ["module", "main"],
    external: ["cloudflare:workers", "node:*", ...builtinModules],
    plugins: [compiledWasm],
    write: false,
    logLevel: "silent",
  });

  mf = new Miniflare({
    modules: [
      {
        type: "ESModule",
        path: "worker.mjs",
        contents: bundle.outputFiles[0]?.text ?? "",
      },
      wasmModule(),
    ],
    compatibilityDate: COMPATIBILITY_DATE,
    compatibilityFlags: COMPATIBILITY_FLAGS,
    durableObjects: { IMP: { className: "Imp", useSQLite: true } },
    workerLoaders: { LOADER: {} },
  });
});

after(async () => {
  await mf.dispose();
});

const done = { ok: true, error: "" };

const starter = readFileSync(
  path.join(
    root,
    "..",
    "host",
    "src",
    "studio",
    "guide",
    "starter",
    "server.ts"
  ),
  "utf-8"
);

const ready = (data: string) =>
  `The preview is ready: the user sees Notes in its tab, on ${data}, with Save and Discard. Tell them what to try; only they can save.`;

/** The notes app as the shell shows it: whether it is a draft, what Undo does, and the texts its read answers. */
async function notes() {
  const it = await imp();
  const app = (await it.apps()).find(({ id }) => id === "notes");
  const texts = (await it.notes()).map((note) => note.text);

  return { draft: app?.draft, undo: app?.undo, texts };
}

const draft = (...texts: string[]) => ({ draft: true, undo: "", texts });

const saved = (undo: string, ...texts: string[]) => ({
  draft: false,
  undo,
  texts,
});

/** Writes the starter's server.ts with one change into the workspace and previews it. */
async function preview(from: string, to: string) {
  const it = await imp();
  const changed = starter.replace(from, to);

  assert.notEqual(changed, starter);
  await it.write("notes/server.ts", changed);

  return await it.tool("preview_app", { app: "notes" });
}

test("the imp writes a starter in its workspace, previews it on empty data, and the person saves it", async () => {
  const it = await imp();
  const wrote = await it.tool("app_code", { app: "notes" });

  assert.match(wrote.text, /^Wrote \/w\/apps\/notes\/ \(a starter app/);
  assert.equal(await it.read("notes/server.ts"), starter);
  assert.match(await it.read("GUIDE.md"), /# Building an Imp app/);
  assert.deepEqual(await it.tool("preview_app", { app: "notes" }), {
    failed: false,
    text: ready("empty data (the app is new)"),
  });
  assert.deepEqual(await notes(), draft());
  assert.deepEqual(await it.call("notesAddNote", ["Draft only"]), done);
  assert.deepEqual(await notes(), draft("Draft only"));
  // The draft's screen, built by the Worker's esbuild.
  assert.match(await it.screen("notes"), /__impScreen/);
  // Only the person decides: Undo waits for the preview to be saved or discarded.
  assert.deepEqual(await it.call("appsUndo", ["notes"]), {
    ok: false,
    error: "Save or discard the preview first.",
  });
  assert.deepEqual(await it.call("appsSave", ["notes"]), done);
  // What was tried in the draft went with it; undoing the save that made the app would remove it.
  assert.deepEqual(await notes(), saved("remove"));
  assert.deepEqual(await it.call("notesAddNote", ["Kept"]), done);
});

test("a preview refuses a screen that imports what the frame has not", async () => {
  const it = await imp();
  const screen = await it.read("notes/app.tsx");

  await it.write(
    "notes/app.tsx",
    screen.replace(
      'from "react";',
      'from "react";\nimport fs from "node:fs";\nvoid fs;'
    )
  );

  const refused = await it.tool("preview_app", { app: "notes" });

  assert.equal(refused.failed, true);
  assert.match(refused.text, /app\.tsx imports "node:fs"/);
  await it.write("notes/app.tsx", screen);
});

test("a change previews on a copy of the data, and Undo brings back the version before", async () => {
  const it = await imp();
  const shown = await preview("row.text }", "row.text.toUpperCase() }");

  assert.equal(shown.text, ready("a copy of the user's data"));
  assert.deepEqual(await it.call("notesAddNote", ["Draft only"]), done);
  assert.deepEqual(await notes(), draft("KEPT", "DRAFT ONLY"));
  // The live version's data is untouched by the draft.
  assert.deepEqual(await it.call("appsDiscard", ["notes"]), done);
  assert.deepEqual(await notes(), saved("remove", "Kept"));
  await preview("row.text }", 'row.text + "!" }');
  assert.deepEqual(await it.call("appsSave", ["notes"]), done);
  // The data's structure did not change, so Undo keeps what the person entered since.
  assert.deepEqual(await notes(), saved("keep", "Kept!"));
  assert.deepEqual(await it.call("notesAddNote", ["Later"]), done);
  assert.deepEqual(await it.call("appsUndo", ["notes"]), done);
  assert.deepEqual(await notes(), saved("remove", "Kept", "Later"));
});

test("a saved migration cannot change; undoing a save that added one restores the data from before it", async () => {
  const it = await imp();
  const changed = await preview("text TEXT NOT NULL", "text TEXT");

  assert.equal(changed.failed, true);
  assert.match(changed.text, /Migration 1 in server\.ts differs/);
  await preview('NOT NULL)"]', 'NOT NULL)", "CREATE TABLE tags (name TEXT)"]');
  assert.deepEqual(await it.call("appsSave", ["notes"]), done);
  assert.deepEqual(await it.call("notesAddNote", ["After"]), done);
  assert.deepEqual(await notes(), saved("data", "Kept", "Later", "After"));
  assert.deepEqual(await it.call("appsUndo", ["notes"]), done);
  assert.deepEqual(await notes(), saved("remove", "Kept", "Later"));
});

test("an Imp started again has the saved app and its draft; Undo removes the app the save made", async () => {
  await preview("row.text }", "row.text.toUpperCase() }");
  await (await imp()).restart();

  const it = await imp();

  assert.deepEqual(await notes(), draft("KEPT", "LATER"));
  assert.deepEqual(await it.call("appsDiscard", ["notes"]), done);
  assert.deepEqual(await it.call("appsUndo", ["notes"]), done);

  // Todos is left, as a new Imp has it.
  assert.deepEqual(
    (await it.apps()).map(({ id }) => id),
    ["todos"]
  );
});
