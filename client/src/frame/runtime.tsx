// The frame an app's screen runs in (frame.html): React, the kit and the libraries sdk/libraries.ts names, handed to the screen's script as `__impRuntime`
// (host/src/studio/screens.ts), and the bridge to the shell, which is the screen's only way out. The shell sends the
// script; the frame runs it and renders its default export, and every read, write and link goes back over the bridge.
import * as d3Array from "d3-array";
import * as d3Scale from "d3-scale";
import * as d3Paths from "d3-shape";
import * as dateFns from "date-fns";
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import { type RuntimeName, SCREEN_LIBRARIES } from "../../../sdk/libraries.ts";
import { Component, useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  type AppData,
  DataContext,
  OpenLinkContext,
  type ReadListener,
  ReadErrorContext,
  type Reply,
} from "../kit/data.tsx";
import { kit } from "../kit/kit.ts";
import { artSource, Callout } from "../kit/layout.tsx";
import "../design/tokens.css";
import "../design/look.css";
import "../kit/kit.css";
import "../kit/blocks.css";
import "./frame.css";
import {
  type FrameMessage,
  isFromShell,
  isText,
  shellMessage,
} from "./bridge.ts";

const say = (message: FrameMessage) => {
  window.parent.postMessage(message, "*");
};

let next = 0;
const reads = new Map<number, ReadListener>();
const writes = new Map<number, (reply: Reply) => void>();

const data: AppData = {
  read(name, args, listener) {
    next += 1;
    const id = next;

    reads.set(id, listener);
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

/** A screen that throws as it renders says what went wrong, in place of the screen, and tells the shell. */
type BoundaryProps = {
  readonly children: React.JSX.Element;
  readonly onFailed: (why: string) => void;
};

class Boundary extends Component<BoundaryProps, { readonly error: string }> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { error: "" };
  }

  static getDerivedStateFromError(cause: unknown) {
    return { error: cause instanceof Error ? cause.message : String(cause) };
  }

  override componentDidCatch(cause: unknown) {
    this.props.onFailed(cause instanceof Error ? cause.message : String(cause));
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
          <Boundary
            onFailed={(why) => {
              say({ type: "failed", why });
            }}
          >
            <View />
          </Boundary>
        </ReadErrorContext>
      </OpenLinkContext>
    </DataContext>
  );
}

/** What the frame carries for a screen to import. */
const runtime = {
  React,
  jsx,
  kit,
  dateFns,
  d3Array,
  d3Scale,
  d3Paths,
};

/** What a screen may import, by the names sdk/libraries.ts gives them: the type check fails when one is not carried. */
const carried: readonly (keyof typeof runtime)[] = Object.values(
  SCREEN_LIBRARIES
) satisfies readonly RuntimeName[];

const offered = Object.fromEntries(
  carried.map((name) => [name, runtime[name]])
);

const root = createRoot(document.querySelector("#root") ?? document.body);

/** Whether the screen's script left a module of exports: it defines `__impScreen` as one (host/src/studio/screens.ts). */
const isModule = (
  exported: unknown
): exported is { readonly default: unknown } =>
  typeof exported === "object" && exported !== null && "default" in exported;

/** Whether a screen's default export is a component: a function exported as a screen's default is the one its file declares. */
const isScreen = (exported: unknown): exported is React.ComponentType =>
  typeof exported === "function";

/** Renders the default export the screen's script put on `__impScreen`. */
function show() {
  const exported = "__impScreen" in window ? window.__impScreen : undefined;
  const view = isModule(exported) ? exported.default : undefined;

  if (!isScreen(view)) {
    say({ type: "failed", why: "app.tsx has no default export to show." });

    return;
  }

  root.render(<Screen view={view} />);
}

/** Runs the screen's script, which the host built and the shell sent, as a script of the frame's own. */
async function load(code: string) {
  Reflect.set(globalThis, "__impRuntime", offered);

  const script = document.createElement("script");

  const url = URL.createObjectURL(
    new Blob([code], { type: "text/javascript" })
  );

  try {
    await new Promise<void>((resolve, reject) => {
      script.addEventListener("load", () => {
        resolve();
      });
      script.addEventListener("error", () => {
        reject(new Error("The screen's script did not load."));
      });
      script.src = url;
      document.head.append(script);
    });
  } finally {
    URL.revokeObjectURL(url);
  }

  show();
}

/** Answers the shell: a screen to load, the colour scheme, and the answers to the screen's reads and writes. */
function hear(event: MessageEvent) {
  if (event.source !== window.parent) {
    return;
  }

  const message = isFromShell(event.data)
    ? shellMessage(event.data)
    : undefined;

  if (message?.type === "load") {
    document.documentElement.dataset.scheme = message.scheme;
    artSource.base = message.assets;
    load(message.code).catch((cause: unknown) => {
      say({
        type: "failed",
        why: cause instanceof Error ? cause.message : String(cause),
      });
    });
  } else if (message?.type === "scheme") {
    document.documentElement.dataset.scheme = message.scheme;
  } else if (message?.type === "answer") {
    reads.get(message.id)?.answer(message.value);
  } else if (message?.type === "unanswered") {
    reads.get(message.id)?.failed(message.why);
  } else if (message?.type === "reply") {
    writes.get(message.id)?.(message.reply);
    writes.delete(message.id);
  }
}

/** Starts the frame: listens to the shell and to the kit's links, and tells the shell it is ready. */
function start() {
  window.addEventListener("imp:open", (event) => {
    if (event instanceof CustomEvent && isText(event.detail)) {
      openLink(event.detail);
    }
  });
  window.addEventListener("message", hear);
  say({ type: "ready" });
}

start();
