// The Swift helper (desktop/native/main.swift), started once the app is ready and spoken to in JSON lines over its stdin and
// stdout: meetings and dictation, which only macOS's own frameworks do. Where there is no helper (a checkout on Linux,
// or one not built yet) every request fails plainly, and the shell offers neither.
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

export class Helper {
  #child: ChildProcessWithoutNullStreams | undefined;
  #next = 0;
  readonly #pending = new Map<number, Pending>();
  readonly #listeners = new Map<string, Set<(value: Json) => void>>();

  /** Whether there is a helper to ask. */
  get available() {
    return this.#child !== undefined;
  }

  async start(data: string, agent: boolean) {
    const file = helperPath();

    if (process.platform !== "darwin" || !(await present(file))) {
      return;
    }

    const child = spawn(file, [data], {
      env: { ...process.env, IMP_HELPER_AGENT: agent ? "1" : "" },
    });

    this.#child = child;
    createInterface({ input: child.stdout }).on("line", (line) => {
      this.#line(line);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      process.stderr.write(`helper: ${chunk.toString()}`);
    });
    child.on("exit", () => {
      this.#child = undefined;

      for (const waiting of this.#pending.values()) {
        waiting.reject(new Error("The helper stopped."));
      }

      this.#pending.clear();
    });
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
      for (const listener of this.#listeners.get(parsed.event) ?? []) {
        listener(parsed.value);
      }

      return;
    }

    const waiting = this.#pending.get(parsed.id);

    this.#pending.delete(parsed.id);

    if (parsed.ok) {
      waiting?.resolve(parsed.value ?? null);
    } else {
      waiting?.reject(new Error(parsed.error ?? "The helper refused."));
    }
  }

  /** Asks the helper to do `op`, such as "meeting.start", and answers what it answers. */
  async ask(op: string, args: Readonly<Record<string, Json>> = {}) {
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
    this.#child?.stdin.end();
  }
}
