// The shell's one way to the host: live sources (`/api/live/<source>`, a server-sent event stream that answers again
// whenever its answer changes, whoever changed it) and calls (`/api/call/<name>`, a POST). The host routes each name to
// the shell or to the app that owns it (host/src/shell-api.ts).
//
// The API is always the page's own origin: the host serves the web build, and the Mac app's main process serves its
// copy under app:// and passes /api/ on to the host the person saved, with the Mac's session with Imp's cloud
// (desktop/main/serve.ts), which the page never holds. A stream is read with fetch rather than EventSource, so the shell
// sees a refusal's status: Imp's cloud refuses a Mac without a session with 401. Streams with the same source and arguments
// share one connection. A browser opens at most six connections to one host, and every open stream holds one, so the
// shell keeps at most five (AGENTS.md) and lets go of all of them while the page is frozen.
import { useEffect, useState } from "react";
import { isJson, isJsonList, isText } from "../frame/bridge.ts";
import type { Json } from "../kit/data.tsx";
import { HostError } from "./host-error.ts";
import { native } from "./native.ts";

/** Where the API answers: the page's own origin, in the browser and in the Mac app alike. */
const { origin } = globalThis.location;

/**
 * The host's own address, for what opens it outside the shell (the computer's screen, the MCP address, a sign-in's
 * way back): the page's origin on the web, the address the person saved in the Mac app; "" before one is saved.
 */
let host = native ? "" : origin;

export const hostOrigin = () => host;

/** The Mac app's host address changed: every stream opens again, to the new host. */
export function setHostOrigin(next: string) {
  let end = next.length;

  // The address without the slashes it may end in.
  while (next[end - 1] === "/") {
    end -= 1;
  }

  host = next.slice(0, end);
  restartStreams();
}

/** Immediately reconnects every open live stream (used on host change or Mac wake-from-sleep). */
export function restartStreams() {
  for (const stream of streams.values()) {
    stream.restart();
  }
}

/**
 * Logs out of Imp's cloud: the cloud ends the session (the Mac app's main process ends its own and forgets it), and
 * the page opens again from the start, where the cloud asks to sign in.
 */
export async function logOut() {
  if (native) {
    await native.cloudSignOut();
  } else {
    const response = await fetch(`${origin}/api/auth/sign-out`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      credentials: "include",
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      throw new HostError("Imp's cloud couldn't log you out. Try again.");
    }
  }

  globalThis.location.assign("/");
}

/** Makes the change the shell names, with its arguments in order. */
export async function call<T = Json>(
  name: string,
  args: readonly Json[] = []
): Promise<T> {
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
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the host's answer is JSON of the shape its call declares, which the shell cannot check.
  return (await response.json()) as T;
}

/** An app's screen, the script the host built from its app.tsx (/api/screen/<id>), or why it could not be fetched. */
export async function screenScript(
  app: string,
  version: string,
  signal: AbortSignal
): Promise<
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly why: string }
> {
  try {
    const response = await fetch(`/api/screen/${app}?v=${version}`, {
      credentials: "include",
      signal,
    });

    return response.ok
      ? { ok: true, code: await response.text() }
      : {
          ok: false,
          why: `The host answered ${response.status} for this app's screen.`,
        };
  } catch (cause) {
    return {
      ok: false,
      why: cause instanceof Error ? cause.message : String(cause),
    };
  }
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
    this.#follow(abort.signal).catch((cause: unknown) => {
      console.warn(`live ${this.#source}:`, cause);
    });
  }

  /** Reads the stream until it ends or fails, then says so; a stream stopped on purpose ends without a word. */
  async #follow(signal: AbortSignal) {
    let ended: HostError;

    try {
      await this.#read(signal);
      ended = new HostError(`The live ${this.#source} stream ended.`);
    } catch (cause) {
      if (signal.aborted) {
        return;
      }

      ended = cause instanceof HostError ? cause : new HostError(String(cause));
    }

    this.#ended(ended);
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

      const error = new HostError(
        isText(why) ? why : "The host could not answer."
      );

      this.error = error;

      for (const listener of this.listeners) {
        listener.failed(error);
      }

      return;
    }

    // The host writes every answer with JSON.stringify (host/src/live/live.ts).
    const value: unknown = JSON.parse(data);

    if (!isJson(value)) {
      return;
    }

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
      throw new HostError(
        `The host answered ${response.status} for ${this.#source}.`
      );
    }

    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();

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
export function follow(
  source: string,
  args: readonly Json[],
  listener: Listener
) {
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

/** What a closed source's effect leaves to clean up: nothing. */
const stayClosed = () => {
  // A source that never opened has nothing to close.
};

export type Live<T> = {
  readonly value: T | undefined;
  readonly error: HostError | undefined;
};

/** A live source in a component: its latest answer and why it last failed. `on` false keeps it closed. */
export function useLive<T>(
  source: string,
  args: readonly Json[] = [],
  on = true
): Live<T> {
  const key = JSON.stringify(args);

  const [state, setState] = useState<{
    readonly of: string;
    readonly live: Live<T>;
  }>({
    of: "",
    live: { value: undefined, error: undefined },
  });

  const of = `${source} ${key}`;

  useEffect(() => {
    // `key` is the JSON of the arguments this hook was given.
    const given: unknown = JSON.parse(key);

    if (!on || !isJsonList(given)) {
      return stayClosed;
    }

    const asked = `${source} ${key}`;

    return follow(source, given, {
      answer: (value) => {
        // SAFETY: each source's shape is the host's (types.ts names them).
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a source answers JSON of the shape types.ts names, which the shell cannot check.
        setState({ of: asked, live: { value: value as T, error: undefined } });
      },
      failed: (error) => {
        setState((now) => ({
          of: asked,
          live: { value: now.of === asked ? now.live.value : undefined, error },
        }));
      },
    });
  }, [source, key, on]);

  return on && state.of === of
    ? state.live
    : { value: undefined, error: undefined };
}
