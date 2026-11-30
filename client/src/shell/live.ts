// The shell's one way to the host: live sources (`/api/live/<source>`, a server-sent event stream that answers again
// whenever its answer changes, whoever changed it) and calls (`/api/call/<name>`, a POST). The host routes each name to
// the shell or to the app that owns it (host/src/shell-api.ts).
//
// The API is always the page's own origin: the host serves the web build, and the Mac app's main process serves its
// copy under app:// and passes /api/ on to the host the person saved, with the Mac's session with Imp's cloud
// (desktop/main.ts), which the page never holds. A stream is read with fetch rather than EventSource, so the shell
// sees a refusal's status: Imp's cloud refuses a Mac without a session with 401. Streams with the same source and arguments
// share one connection. A browser opens at most six connections to one host, and every open stream holds one, so the
// shell keeps at most five (AGENTS.md) and lets go of all of them while the page is frozen.
import { useEffect, useState } from "react";
import type { Json } from "../kit/data.tsx";
import { native } from "./native.ts";

/** Why a stream or a call failed: `signedOut` when Imp's cloud wants this Mac signed in. */
export class HostError extends Error {
  readonly signedOut: boolean;

  constructor(message: string, signedOut = false) {
    super(message);
    this.signedOut = signedOut;
  }
}

/** Where the API answers: the page's own origin, in the browser and in the Mac app alike. */
const origin = globalThis.location.origin;

/**
 * The host's own address, for what opens it outside the shell (the computer's screen, the MCP address, a sign-in's
 * way back): the page's origin on the web, the address the person saved in the Mac app; "" before one is saved.
 */
let host = native ? "" : origin;

export const hostOrigin = () => host;

/** The Mac app's host address changed: every stream opens again, to the new host. */
export function setHostOrigin(next: string) {
  host = next.replace(/\/+$/, "");
  for (const stream of streams.values()) {
    stream.restart();
  }
}

/** Makes the change the shell names, with its arguments in order. */
export async function call<T = Json>(name: string, args: readonly Json[] = []): Promise<T> {
  const response = await fetch(`${origin}/api/call/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(args),
    credentials: "include",
    signal: AbortSignal.timeout(30_000),
  });

  if (response.status === 401) {
    throw new HostError("Sign in to Imp first.", true);
  }

  if (!response.ok) {
    throw new HostError(`The host answered ${response.status} for ${name}.`);
  }

  // SAFETY: the caller names the shape the host's call answers (host/src/shell-api.ts).
  return (await response.json()) as T;
}

type Listener = {
  readonly answer: (value: Json) => void;
  readonly failed: (error: HostError) => void;
};

/** How long a stream waits before it opens again after it ended, growing with each failure in a row. */
const backoff = (failures: number) => Math.min(10_000, 500 * 2 ** failures);

/** Whether the browser froze the page (a background tab, the back/forward cache): it then holds no connections. */
let frozen = false;

/** One stream to the host, shared by everyone who reads the same source with the same arguments. */
class Stream {
  readonly listeners = new Set<Listener>();
  last: Json | undefined;
  error: HostError | undefined;
  #abort: AbortController | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #failures = 0;
  readonly #source: string;
  readonly #args: string;

  constructor(source: string, args: string) {
    this.#source = source;
    this.#args = args;
  }

  start() {
    if (this.#abort || frozen || !host) {
      return;
    }

    const abort = new AbortController();

    this.#abort = abort;
    this.#read(abort.signal).then(
      () => {
        this.#ended(new HostError(`The live ${this.#source} stream ended.`));
      },
      (cause: unknown) => {
        if (!abort.signal.aborted) {
          this.#ended(cause instanceof HostError ? cause : new HostError(String(cause)));
        }
      }
    );
  }

  stop() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#abort?.abort();
    this.#abort = undefined;
  }

  restart() {
    this.stop();
    this.#failures = 0;
    this.start();
  }

  #ended(error: HostError) {
    this.#abort = undefined;
    this.error = error;
    for (const listener of this.listeners) {
      listener.failed(error);
    }

    // A refusal no retry gets past waits for the person; anything else opens again.
    if (!error.signedOut && this.listeners.size > 0) {
      this.#failures += 1;
      this.#timer = setTimeout(() => {
        this.#timer = undefined;
        this.start();
      }, backoff(this.#failures));
    }
  }

  #event(kind: string, data: string) {
    if (kind === "failure") {
      const why: unknown = JSON.parse(data);
      const error = new HostError(typeof why === "string" ? why : "The host could not answer.");

      this.error = error;
      for (const listener of this.listeners) {
        listener.failed(error);
      }

      return;
    }

    // SAFETY: the host writes every answer with JSON.stringify (host/src/live/live.ts).
    const value = JSON.parse(data) as Json;

    this.#failures = 0;
    this.error = undefined;
    this.last = value;
    for (const listener of this.listeners) {
      listener.answer(value);
    }
  }

  async #read(signal: AbortSignal) {
    const response = await fetch(
      `${origin}/api/live/${this.#source}?args=${encodeURIComponent(this.#args)}`,
      { credentials: "include", signal }
    );

    if (response.status === 401) {
      throw new HostError("Sign in to Imp first.", true);
    }

    if (!response.ok || !response.body) {
      throw new HostError(`The host answered ${response.status} for ${this.#source}.`);
    }

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";

    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- a stream's events arrive one after another.
      const { done, value } = await reader.read();

      if (done) {
        return;
      }

      buffer += value;

      let end = buffer.indexOf("\n\n");

      while (end >= 0) {
        this.#parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf("\n\n");
      }
    }
  }

  /** One event's lines: `event:` names a failure, `data:` carries the answer, and a comment is a heartbeat. */
  #parse(block: string) {
    let kind = "message";
    const data: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        kind = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        data.push(line.slice(5).trimStart());
      }
    }

    if (data.length > 0) {
      this.#event(kind, data.join("\n"));
    }
  }
}

const streams = new Map<string, Stream>();

/** Follows a live source: `answer` with each answer (the last one at once, when there is one). Answers how to stop. */
export function follow(source: string, args: readonly Json[], listener: Listener) {
  const key = `${source} ${JSON.stringify(args)}`;
  let stream = streams.get(key);

  if (!stream) {
    stream = new Stream(source, JSON.stringify(args));
    streams.set(key, stream);
  }

  const shared = stream;

  shared.listeners.add(listener);
  if (shared.last !== undefined) {
    listener.answer(shared.last);
  }
  shared.start();

  return () => {
    shared.listeners.delete(listener);
    if (shared.listeners.size === 0) {
      shared.stop();
      streams.delete(key);
    }
  };
}

const freeze = () => {
  frozen = true;
  for (const stream of streams.values()) {
    stream.stop();
  }
};

const resume = () => {
  frozen = false;
  for (const stream of streams.values()) {
    stream.start();
  }
};

document.addEventListener("freeze", freeze);
document.addEventListener("resume", resume);
globalThis.addEventListener("pagehide", (event) => {
  if (event.persisted) {
    freeze();
  }
});
globalThis.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    resume();
  }
});

export type Live<T> = { readonly value: T | undefined; readonly error: HostError | undefined };

/** A live source in a component: its latest answer and why it last failed. `on` false keeps it closed. */
export function useLive<T>(source: string, args: readonly Json[] = [], on = true): Live<T> {
  const key = JSON.stringify(args);
  const [state, setState] = useState<{ readonly of: string; readonly live: Live<T> }>({
    of: "",
    live: { value: undefined, error: undefined },
  });
  const of = `${source} ${key}`;

  useEffect(() => {
    if (!on) {
      return undefined;
    }

    const asked = `${source} ${key}`;

    // SAFETY: `key` is the JSON of the arguments this hook was given.
    return follow(source, JSON.parse(key) as Json[], {
      answer: (value) => {
        // SAFETY: each source's shape is the host's (types.ts names them).
        setState({ of: asked, live: { value: value as T, error: undefined } });
      },
      failed: (error) => {
        setState((now) => ({ of: asked, live: { value: now.of === asked ? now.live.value : undefined, error } }));
      },
    });
  }, [source, key, on]);

  return on && state.of === of ? state.live : { value: undefined, error: undefined };
}
