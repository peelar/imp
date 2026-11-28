// Live answers, and the calls that change them. Every resource the shell shows is a server-sent event stream: the host
// sends the answer when the stream opens, and again whenever one of its topics changes and the new answer differs.
// Writes name the topics they change (`changed("app:todos")`), so the agent's changes and the user's reach every open
// view the same way. A change the shell asks for is a Call, which answers a Reply; each context names its own calls in
// its shell.ts.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Json } from "../../../sdk/app.ts";

export class Topics {
  readonly #listeners = new Map<string, Set<() => void>>();

  on(topic: string, listener: () => void): () => void {
    let set = this.#listeners.get(topic);

    if (!set) {
      this.#listeners.set(topic, (set = new Set()));
    }

    set.add(listener);

    return () => {
      set.delete(listener);

      if (set.size === 0) {
        this.#listeners.delete(topic);
      }
    };
  }

  changed(topic: string): void {
    // A copy: a listener may stop listening while it is told.
    const listeners = [...(this.#listeners.get(topic) ?? [])];

    for (const listener of listeners) {
      listener();
    }
  }
}

/** What a source answers: anything JSON writes as it is. */
export type Answer =
  | null
  | boolean
  | number
  | string
  | readonly Answer[]
  | { readonly [key: string]: Answer };

export type LiveSource = {
  /** The topics whose changes can change this answer. */
  readonly topics: readonly string[];
  readonly load: () => Promise<Answer>;
};

/** What a change answers: `ok`, or not and why. */
export type Reply = { readonly ok: boolean; readonly error: string };

/** A change the shell asks for, with its arguments in order. */
export type Call = (args: readonly Json[]) => Promise<Answer> | Answer;

/** A context's calls, by the names the shell calls them. */
export type Calls = readonly (readonly [name: string, call: Call])[];

export const ok: Reply = { ok: true, error: "" };

export const refused = (error: string): Reply => ({ ok: false, error });

/** What went wrong, in the words of the error. */
export const why = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

const isText = (value: Json | undefined): value is string =>
  typeof value === "string";

/** The text argument at a position; "" when the shell sent none there. */
export const text = (args: readonly Json[], at: number) => {
  const value = args[at];

  return isText(value) ? value : "";
};

export type LiveStream = {
  readonly req: IncomingMessage;
  readonly res: ServerResponse;
  readonly topics: Topics;
  readonly source: LiveSource;
};

const HEARTBEAT_MS = 20_000;

/** Changes that arrive together, such as a streamed reply's tokens, are sent as one answer at most this often. */
const COALESCE_MS = 40;

const EVENT_STREAM = {
  "content-type": "text/event-stream",
  "cache-control": "no-store",
  connection: "keep-alive",
  "x-accel-buffering": "no",
};

/**
 * The events of one resource, written with `write` until `stop`: the answer now, and a new one whenever a topic changes
 * and the answer differs. `first` resolves once the first answer is written.
 */
function liveEvents(
  topics: Topics,
  source: LiveSource,
  write: (event: string) => void
) {
  let closed = false;
  let last = "";
  let loading = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Sends the answer when it differs from the last one sent. */
  const send = async () => {
    const value = JSON.stringify(await source.load());

    if (!closed && value !== last) {
      last = value;
      write(`data: ${value}\n\n`);
    }
  };

  /** One load at a time: a change that arrives during a load asks for another when it ends. */
  const push = async () => {
    if (loading) {
      again = true;

      return;
    }

    loading = true;
    again = false;

    try {
      await send();
    } catch (error) {
      again = false;

      if (!closed) {
        write(
          `event: failure\ndata: ${JSON.stringify(error instanceof Error ? error.message : String(error))}\n\n`
        );
      }
    } finally {
      loading = false;
    }

    if (again && !closed) {
      await push();
    }
  };

  const schedule = () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      push().catch((cause: unknown) => {
        console.error("live:", cause);
      });
    }, COALESCE_MS);
  };

  const off = source.topics.map((topic) => topics.on(topic, schedule));

  const heartbeat = setInterval(() => {
    write(": heartbeat\n\n");
  }, HEARTBEAT_MS);

  return {
    first: push(),
    stop: () => {
      closed = true;
      clearInterval(heartbeat);
      clearTimeout(timer);

      for (const stop of off) {
        stop();
      }
    },
  };
}

/** Serves one resource as an event stream until the client goes away. */
export async function serveLive({ req, res, topics, source }: LiveStream) {
  res.writeHead(200, EVENT_STREAM);

  const events = liveEvents(topics, source, (event) => {
    res.write(event);
  });

  req.on("close", () => {
    events.stop();
  });
  await events.first;
}

/** One resource as an event stream in a web Response, as a Worker serves it, until the client goes away. */
export function liveResponse(topics: Topics, source: LiveSource): Response {
  const encoder = new TextEncoder();
  let events: ReturnType<typeof liveEvents> | undefined;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      events = liveEvents(topics, source, (event) => {
        controller.enqueue(encoder.encode(event));
      });
      await events.first;
    },
    cancel() {
      events?.stop();
    },
  });

  return new Response(body, { headers: EVENT_STREAM });
}
