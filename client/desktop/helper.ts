// The Swift helper (helper/main.swift), started once the app is ready and spoken to in JSON lines over its stdin and
// stdout: meetings and dictation, which only macOS's own frameworks do. Where there is no helper (a checkout on Linux,
// or one not built yet) every request fails plainly, and the shell offers neither.
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { app } from "electron";

type Pending = { readonly resolve: (value: unknown) => void; readonly reject: (error: Error) => void };

/** Where the built helper is: in the app's Resources, or helper/build in a checkout. */
const helperPath = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, "ImpHelper")
    : path.join(import.meta.dirname, "..", "helper", "build", "ImpHelper");

export class Helper {
  #child: ChildProcessWithoutNullStreams | undefined;
  #next = 0;
  readonly #pending = new Map<number, Pending>();
  readonly #listeners = new Map<string, Set<(value: unknown) => void>>();

  /** Whether there is a helper to ask. */
  get available() {
    return this.#child !== undefined;
  }

  start(data: string, agent: boolean) {
    const file = helperPath();

    if (process.platform !== "darwin" || !existsSync(file)) {
      return;
    }

    const child = spawn(file, [data], { env: { ...process.env, IMP_HELPER_AGENT: agent ? "1" : "" } });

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
    let message: unknown;

    try {
      message = JSON.parse(line);
    } catch {
      return;
    }

    if (typeof message !== "object" || message === null) {
      return;
    }

    if ("event" in message && typeof message.event === "string") {
      const value = "value" in message ? message.value : undefined;

      for (const listener of this.#listeners.get(message.event) ?? []) {
        listener(value);
      }

      return;
    }

    const id = "id" in message ? message.id : undefined;
    const waiting = typeof id === "number" ? this.#pending.get(id) : undefined;

    if (!waiting || typeof id !== "number") {
      return;
    }

    this.#pending.delete(id);
    if ("ok" in message && message.ok === true) {
      waiting.resolve("value" in message ? message.value : undefined);
    } else {
      waiting.reject(new Error("error" in message && typeof message.error === "string" ? message.error : "The helper refused."));
    }
  }

  /** Asks the helper to do `op`, such as \"meeting.start\", and answers what it answers. */
  async ask(op: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const child = this.#child;

    if (!child) {
      throw new Error("This needs Imp on a Mac.");
    }

    this.#next += 1;

    const id = this.#next;
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();

    this.#pending.set(id, { resolve, reject });
    child.stdin.write(`${JSON.stringify({ ...args, id, op })}\n`);

    return await promise;
  }

  /** Follows an event the helper sends on its own, such as \"meeting\" or \"heard\". */
  on(event: string, listener: (value: unknown) => void) {
    const all = this.#listeners.get(event) ?? new Set();

    all.add(listener);
    this.#listeners.set(event, all);
  }

  stop() {
    this.#child?.stdin.end();
  }
}
