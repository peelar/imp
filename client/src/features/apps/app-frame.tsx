// An app's screen in the shell: a sandboxed frame (frame.html, without allow-same-origin, so it has no origin and
// reaches nothing) that runs the screen's script, which the shell fetches from the host (/api/screen/<id>?v=<screen>)
// and hands it. Every read the screen follows and every write it makes comes back here over the bridge
// (frame/bridge.ts), and goes to the host under the app's names: `useRead("list")` in the todos app is the live
// source `todosList`, `useWrite("setDone")` the call `todosSetDone`.
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type ShellMessage,
  frameMessage,
  isFromFrame,
} from "../../frame/bridge.ts";
import type { Json } from "../../kit/data.tsx";
import { Callout } from "../../kit/layout.tsx";
import { nothingToUndo, useShownScheme } from "../../app/env.ts";
import { call, follow, screenScript } from "../../app/live.ts";
import { openURL } from "../../app/parts.tsx";
import type { Reply } from "../../app/types.ts";

/** An app's operation as the host names it: the app's id, then the operation's name with a capital. */
const operationName = (app: string, name: string) =>
  `${app}${name.slice(0, 1).toUpperCase()}${name.slice(1)}`;

/** The most reads a screen may follow at once: the shell keeps five streams in all (AGENTS.md). */
const MAX_READS = 2;

type Screen = { readonly of: string; readonly code: string };

/** The screen's script, fetched again only when its version changes, and why it could not be. */
function useScreen(app: string, screen: string) {
  const [code, setCode] = useState<Screen>();
  const [failure, setFailure] = useState({ of: "", why: "" });
  const of = `${app} ${screen}`;

  useEffect(() => {
    const abort = new AbortController();
    const asked = `${app} ${screen}`;
    let current = true;

    const load = async () => {
      const loaded = await screenScript(app, screen, abort.signal);

      if (current && loaded.ok) {
        setCode({ of: asked, code: loaded.code });
      } else if (current && !loaded.ok) {
        setFailure({ of: asked, why: loaded.why });
      }
    };

    load().catch((cause: unknown) => {
      console.warn("screen:", cause);
    });

    return () => {
      current = false;
      abort.abort();
    };
  }, [app, screen]);

  // A failure belongs to the version it was for: a new one starts without it.
  return { code, problem: failure.of === of ? failure.why : "" };
}

/** Writes for the frame, and answers it with the host's reply, or why the host was not reached. */
async function write(
  app: string,
  name: string,
  args: readonly Json[]
): Promise<Reply> {
  try {
    return await call<Reply>(operationName(app, name), args);
  } catch (cause) {
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

type Bridged = {
  readonly app: string;
  readonly code: Screen | undefined;
  readonly scheme: string;
  /** What the frame says it failed at. */
  readonly failed: (why: string) => void;
};

/**
 * The bridge: what the frame asks for, done for it. A new version of the screen is a new frame (its key). Answers
 * whether the frame said it is ready.
 */
function useBridge(
  frame: RefObject<HTMLIFrameElement | null>,
  { app, code, scheme, failed }: Bridged
) {
  const [readyFor, setReadyFor] = useState("");
  const schemeNow = useRef(scheme);
  const failedNow = useRef(failed);

  // The latest scheme and failure handler, for the frame's messages after this render.
  useEffect(() => {
    schemeNow.current = scheme;
    failedNow.current = failed;
  });

  useEffect(() => {
    const target = frame.current?.contentWindow;

    if (!target || !code) {
      return nothingToUndo;
    }

    const reads = new Map<number, () => void>();

    const say = (message: ShellMessage) => {
      target.postMessage(message, "*");
    };

    const listen = (event: MessageEvent) => {
      if (event.source !== target) {
        return;
      }

      const message = isFromFrame(event.data)
        ? frameMessage(event.data)
        : undefined;

      if (message?.type === "ready") {
        setReadyFor(code.of);
        say({
          type: "load",
          code: code.code,
          scheme: schemeNow.current,
          assets: globalThis.location.origin,
        });
      } else if (message?.type === "read") {
        if (reads.size >= MAX_READS) {
          say({
            type: "unanswered",
            id: message.id,
            why: `A screen may follow ${MAX_READS} reads at once.`,
          });

          return;
        }

        reads.set(
          message.id,
          follow(operationName(app, message.name), message.args, {
            answer: (value) => {
              say({ type: "answer", id: message.id, value });
            },
            failed: (error) => {
              say({ type: "unanswered", id: message.id, why: error.message });
            },
          })
        );
      } else if (message?.type === "unread") {
        reads.get(message.id)?.();
        reads.delete(message.id);
      } else if (message?.type === "write") {
        const reply = async () => {
          say({
            type: "reply",
            id: message.id,
            reply: await write(app, message.name, message.args),
          });
        };

        reply().catch((cause: unknown) => {
          console.warn("write:", cause);
        });
      } else if (message?.type === "open") {
        openURL(message.url);
      } else if (message?.type === "failed") {
        failedNow.current(message.why);
      }
    };

    globalThis.addEventListener("message", listen);

    return () => {
      globalThis.removeEventListener("message", listen);

      for (const stop of reads.values()) {
        stop();
      }
    };
  }, [frame, app, code]);

  return code !== undefined && readyFor === code.of;
}

export function AppFrame({
  app,
  name,
  screen,
}: {
  readonly app: string;
  /** What a screen reader calls the frame: the app's name. */
  readonly name: string;
  /** The version of the screen to show, from the app's tile. */
  readonly screen: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const scheme = useShownScheme();
  const { code, problem: unfetched } = useScreen(app, screen);
  const [failure, setFailure] = useState({ of: "", why: "" });

  const failed = useCallback(
    (why: string) => {
      setFailure({ of: `${app} ${screen}`, why });
    },
    [app, screen]
  );

  const ready = useBridge(frame, { app, code, scheme, failed });
  // What the frame said it failed at, for the version on screen; else why the screen could not be fetched.

  const problem =
    failure.of === `${app} ${screen}` && failure.why !== ""
      ? failure.why
      : unfetched;

  useEffect(() => {
    if (ready) {
      frame.current?.contentWindow?.postMessage(
        { type: "scheme", scheme } satisfies ShellMessage,
        "*"
      );
    }
  }, [ready, scheme]);

  return (
    <div className="s-app-frame">
      {problem && (
        <div className="s-app-problem">
          <Callout testId="app-problem" tone="danger">
            <p className="t-body wrap-anywhere">{problem}</p>
            <p className="t-small ink-muted">Ask your imp in Chat to fix it.</p>
          </Callout>
        </div>
      )}
      {code && (
        <iframe
          className="s-frame"
          data-testid="app-frame"
          key={code.of}
          ref={frame}
          sandbox="allow-scripts"
          src="/frame.html"
          title={name}
        />
      )}
    </div>
  );
}
