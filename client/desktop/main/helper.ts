// The Swift helper (desktop/native/main.swift), started once the app is ready and spoken to in JSON lines over its stdin
// and stdout: meetings and dictation, which only macOS's own frameworks do. Early requests wait for startup instead of
// racing against spawn; an unexpected crash restarts the helper and restores call watching. Where there is no helper
// (a checkout on Linux, or one not built yet) every request fails plainly, and the shell offers neither.
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import {
  arr,
  bool,
  compile,
  int,
  map,
  nul,
  num,
  obj,
  opt,
  recursive,
  str,
  union,
} from "@earendil-works/pi-schema";
import { app } from "electron";
import type { Json } from "../../../sdk/app.ts";
import { report } from "./links.ts";

const json = recursive<Json>("json", (self) =>
  union([nul(), bool(), num(), str(), arr(self), map(self)])
);

/** A line from the helper: an event it sends on its own, or its answer to a request. */
const fromHelper = compile(
  union([
    obj({ event: str(), value: json }),
    obj({ id: int(), ok: bool(), value: opt(json), error: opt(str()) }),
  ])
);

type Pending = {
  readonly resolve: (value: Json) => void;
  readonly reject: (error: Error) => void;
};

/** Where the built helper is: in the app's Resources, or desktop/native/build in a checkout. */
const helperPath = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, "ImpHelper")
    : path.join(import.meta.dirname, "..", "native", "build", "ImpHelper");

/** Whether `file` is there; the helper is built only on a Mac. */
async function present(file: string) {
  try {
    await access(file);

    return true;
  } catch {
    return false;
  }
}

const MAX_RESTARTS = 5;

export class Helper {
  #child: ChildProcessWithoutNullStreams | undefined;
  #next = 0;
  #stopping = false;
  #restarts = 0;
  #restartTimer: ReturnType<typeof setTimeout> | undefined;
  #started: Promise<void> = Promise.resolve();
  #launch: { readonly data: string; readonly agent: boolean } | undefined;
  #watching = false;
  readonly #pending = new Map<number, Pending>();
  readonly #listeners = new Map<string, Set<(value: Json) => void>>();

  /** Whether there is a helper to ask, once startup has finished. */
  get available() {
    return this.#child !== undefined;
  }

  /** Waits until the initial start attempt has finished, so early IPC calls never race against spawn. */
  async ready() {
    await this.#started;

    return this.#child !== undefined;
  }

  async start(data: string, agent: boolean) {
    this.#launch = { data, agent };
    this.#stopping = false;
    this.#started = this.#spawn();

    await this.#started;
  }

  /** Restarts the helper if it died (for instance after sleep/wake). */
  async ensureAlive() {
    if (this.#child || this.#stopping || !this.#launch) {
      return;
    }

    this.#restarts = 0;
    await this.#spawn();
    await this.#restoreWatch();
  }

  async #spawn() {
    const launch = this.#launch;

    if (!launch || this.#child || this.#stopping) {
      return;
    }

    const file = helperPath();

    if (process.platform !== "darwin" || !(await present(file))) {
      return;
    }

    const child = spawn(file, [launch.data], {
      env: { ...process.env, IMP_HELPER_AGENT: launch.agent ? "1" : "" },
    });

    this.#child = child;
    createInterface({ input: child.stdout }).on("line", (line) => {
      this.#line(line);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      process.stderr.write(`helper: ${chunk.toString()}`);
    });
    child.on("exit", () => {
      this.#onExit(child);
    });
  }

  #onExit(child: ChildProcessWithoutNullStreams) {
    if (this.#child === child) {
      this.#child = undefined;
    }

    for (const waiting of this.#pending.values()) {
      waiting.reject(new Error("The helper stopped."));
    }

    this.#pending.clear();

    if (this.#stopping || !this.#launch || this.#restarts >= MAX_RESTARTS) {
      return;
    }

    this.#restarts += 1;

    const delay = Math.min(10_000, 500 * 2 ** (this.#restarts - 1));

    this.#restartTimer = setTimeout(() => {
      this.#restartTimer = undefined;
      this.#respawn().catch(report);
    }, delay);
  }

  async #respawn() {
    await this.#spawn();
    await this.#restoreWatch();
  }

  async #restoreWatch() {
    if (!this.#child || !this.#watching) {
      return;
    }

    const state = await this.ask("meeting.watch", { on: true });

    this.#emit("meeting", state);
  }

  #emit(event: string, value: Json) {
    for (const listener of this.#listeners.get(event) ?? []) {
      listener(value);
    }
  }

  #line(line: string) {
    let parsed: unknown;

    try {
      parsed = JSON.parse(line);
    } catch {
      return;
    }

    if (!fromHelper.check(parsed)) {
      return;
    }

    if ("event" in parsed) {
      this.#restarts = 0;
      this.#emit(parsed.event, parsed.value);

      return;
    }

    const waiting = this.#pending.get(parsed.id);

    this.#pending.delete(parsed.id);

    if (parsed.ok) {
      this.#restarts = 0;
      waiting?.resolve(parsed.value ?? null);
    } else {
      waiting?.reject(new Error(parsed.error ?? "The helper refused."));
    }
  }

  /** Asks the helper to do `op`, such as "meeting.start", and answers what it answers. */
  async ask(op: string, args: Readonly<Record<string, Json>> = {}) {
    await this.#started;

    if (op === "meeting.watch") {
      this.#watching = args.on === true;
    }

    const child = this.#child;

    if (!child) {
      throw new Error("This needs Imp on a Mac.");
    }

    this.#next += 1;

    const id = this.#next;
    const { promise, resolve, reject } = Promise.withResolvers<Json>();

    this.#pending.set(id, { resolve, reject });
    child.stdin.write(`${JSON.stringify({ ...args, id, op })}\n`);

    return await promise;
  }

  /** Follows an event the helper sends on its own, such as "meeting" or "heard". */
  on(event: string, listener: (value: Json) => void) {
    const all = this.#listeners.get(event) ?? new Set();

    all.add(listener);
    this.#listeners.set(event, all);
  }

  stop() {
    this.#stopping = true;
    clearTimeout(this.#restartTimer);
    this.#restartTimer = undefined;
    this.#child?.stdin.end();
  }
}
