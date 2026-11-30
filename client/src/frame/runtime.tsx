// The frame an app's screen runs in (frame.html): React and the kit, handed to the screen's script as `__impRuntime`
// (host/src/studio/screens.ts), and the bridge to the shell, which is the screen's only way out. The shell sends the
// script; the frame runs it and renders its default export, and every read, write and link goes back over the bridge.
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import { Component, type ReactNode, useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { type AppData, DataContext, type Json, OpenLinkContext, ReadErrorContext, type Reply } from "../kit/data.tsx";
import { kit } from "../kit/kit.ts";
import { artSource, Callout } from "../kit/layout.tsx";
import "../design/tokens.css";
import "../design/look.css";
import "../kit/kit.css";
import "./frame.css";
import { type FrameMessage, shellMessage } from "./bridge.ts";

const say = (message: FrameMessage) => {
  window.parent.postMessage(message, "*");
};

let next = 0;
const reads = new Map<number, { readonly answer: (value: Json) => void; readonly failed: (why: string) => void }>();
const writes = new Map<number, (reply: Reply) => void>();

const data: AppData = {
  read(name, args, answer, failed) {
    next += 1;
    const id = next;

    reads.set(id, { answer, failed });
    say({ type: "read", id, name, args: [...args] });

    return () => {
      reads.delete(id);
      say({ type: "unread", id });
    };
  },
  write: async (name, args) =>
    await new Promise<Reply>((resolve) => {
      next += 1;
      writes.set(next, resolve);
      say({ type: "write", id: next, name, args: [...args] });
    }),
};

const openLink = (url: string) => {
  say({ type: "open", url });
};

window.addEventListener("imp:open", (event) => {
  if (event instanceof CustomEvent && typeof event.detail === "string") {
    openLink(event.detail);
  }
});

/** A screen that throws as it renders says what went wrong, in place of the screen, and tells the shell. */
class Boundary extends Component<{ readonly children: ReactNode }, { readonly error: string }> {
  override state = { error: "" };

  static getDerivedStateFromError(cause: unknown) {
    return { error: cause instanceof Error ? cause.message : String(cause) };
  }

  override componentDidCatch(cause: unknown) {
    say({ type: "failed", why: cause instanceof Error ? cause.message : String(cause) });
  }

  override render() {
    return this.state.error ? (
      <div className="k-page">
        <Callout testId="screen-error" tone="danger">
          <p className="t-body">This screen stopped: {this.state.error}</p>
          <p className="t-small ink-muted">Ask your imp in Chat to fix it.</p>
        </Callout>
      </div>
    ) : (
      this.props.children
    );
  }
}

function Screen({ view }: { readonly view: React.ComponentType }) {
  const [error, setError] = useState("");
  const report = useCallback((why: string) => {
    setError(why);
  }, []);
  const errors = useMemo(() => ({ error, report }), [error, report]);
  const View = view;

  return (
    <DataContext value={data}>
      <OpenLinkContext value={openLink}>
        <ReadErrorContext value={errors}>
          <Boundary>
            <View />
          </Boundary>
        </ReadErrorContext>
      </OpenLinkContext>
    </DataContext>
  );
}

const runtime = { React, jsx, kit };
const root = createRoot(document.querySelector("#root") ?? document.body);

/** Renders the default export the screen's script put on `__impScreen`. */
function show() {
  const exported: unknown = Reflect.get(globalThis, "__impScreen");
  const view: unknown = typeof exported === "object" && exported !== null ? Reflect.get(exported, "default") : undefined;

  if (typeof view !== "function") {
    say({ type: "failed", why: "app.tsx has no default export to show." });

    return;
  }

  // SAFETY: a function exported as a screen's default is the component the screen's file declares.
  root.render(<Screen view={view as React.ComponentType} />);
}

/** Runs the screen's script, which the host built and the shell sent, as a script of the frame's own. */
function load(code: string) {
  Reflect.set(globalThis, "__impRuntime", runtime);

  const script = document.createElement("script");
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));

  script.src = url;
  script.addEventListener("load", () => {
    URL.revokeObjectURL(url);
    show();
  });
  script.addEventListener("error", () => {
    say({ type: "failed", why: "The screen's script did not load." });
  });
  document.head.append(script);
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent) {
    return;
  }

  const message = shellMessage(event.data);

  if (message?.type === "load") {
    document.documentElement.dataset["scheme"] = message.scheme;
    artSource.base = message.assets;
    load(message.code);
  } else if (message?.type === "scheme") {
    document.documentElement.dataset["scheme"] = message.scheme;
  } else if (message?.type === "answer") {
    reads.get(message.id)?.answer(message.value);
  } else if (message?.type === "unanswered") {
    reads.get(message.id)?.failed(message.why);
  } else if (message?.type === "reply") {
    writes.get(message.id)?.(message.reply);
    writes.delete(message.id);
  }
});

say({ type: "ready" });
