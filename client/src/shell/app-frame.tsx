// An app's screen in the shell: a sandboxed frame (frame.html, without allow-same-origin, so it has no origin and
// reaches nothing) that runs the screen's script, which the shell fetches from the host (/api/screen/<id>?v=<screen>)
// and hands it. Every read the screen follows and every write it makes comes back here over the bridge
// (frame/bridge.ts), and goes to the host under the app's names: `useRead("list")` in the todos app is the live
// source `todosList`, `useWrite("setDone")` the call `todosSetDone`.
import { useEffect, useRef, useState } from "react";
import { type ShellMessage, frameMessage } from "../frame/bridge.ts";
import { Callout } from "../kit/layout.tsx";
import { useShownScheme } from "./env.ts";
import { call, follow } from "./live.ts";
import { openURL } from "./parts.tsx";
import type { Reply } from "./types.ts";

/** An app's operation as the host names it: the app's id, then the operation's name with a capital. */
export const operationName = (app: string, name: string) =>
  `${app}${name.slice(0, 1).toUpperCase()}${name.slice(1)}`;

/** The most reads a screen may follow at once: the shell keeps five streams in all (AGENTS.md). */
const MAX_READS = 2;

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
  const [code, setCode] = useState<{ readonly of: string; readonly code: string }>();
  const [problem, setProblem] = useState("");
  const [ready, setReady] = useState(false);
  const schemeNow = useRef(scheme);

  schemeNow.current = scheme;

  // The screen's script, again only when its version changes.
  useEffect(() => {
    const abort = new AbortController();

    setProblem("");
    fetch(`/api/screen/${app}?v=${screen}`, { credentials: "include", signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`The host answered ${response.status} for this app's screen.`);
        }

        setCode({ of: `${app} ${screen}`, code: await response.text() });
      })
      .catch((cause: unknown) => {
        if (!abort.signal.aborted) {
          setProblem(cause instanceof Error ? cause.message : String(cause));
        }
      });

    return () => {
      abort.abort();
    };
  }, [app, screen]);

  // The bridge: what the frame asks for, done for it. A new version of the screen is a new frame (its key).
  useEffect(() => {
    const target = frame.current?.contentWindow;

    if (!target || !code) {
      return undefined;
    }

    setReady(false);

    const reads = new Map<number, () => void>();
    const say = (message: ShellMessage) => {
      target.postMessage(message, "*");
    };

    const listen = (event: MessageEvent) => {
      if (event.source !== target) {
        return;
      }

      const message = frameMessage(event.data);

      if (message?.type === "ready") {
        setReady(true);
        say({ type: "load", code: code.code, scheme: schemeNow.current, assets: globalThis.location.origin });
      } else if (message?.type === "read") {
        if (reads.size >= MAX_READS) {
          say({ type: "unanswered", id: message.id, why: `A screen may follow ${MAX_READS} reads at once.` });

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
        call<Reply>(operationName(app, message.name), message.args).then(
          (reply) => {
            say({ type: "reply", id: message.id, reply });
          },
          (cause: unknown) => {
            say({
              type: "reply",
              id: message.id,
              reply: { ok: false, error: cause instanceof Error ? cause.message : String(cause) },
            });
          }
        );
      } else if (message?.type === "open") {
        openURL(message.url);
      } else if (message?.type === "failed") {
        setProblem(message.why);
      }
    };

    globalThis.addEventListener("message", listen);

    return () => {
      globalThis.removeEventListener("message", listen);
      for (const stop of reads.values()) {
        stop();
      }
    };
  }, [app, code]);

  useEffect(() => {
    if (ready) {
      frame.current?.contentWindow?.postMessage({ type: "scheme", scheme } satisfies ShellMessage, "*");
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
