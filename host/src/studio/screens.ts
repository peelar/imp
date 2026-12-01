// An app's screen, built on its own. An app's app.tsx is a React component written against Imp's app kit (`@imp/app`,
// client/src/kit); the host bundles it into one script, which the shell runs in a sandboxed frame beside its own page
// (client/src/features/apps/app-frame.tsx). The frame's runtime carries React and the kit, so a screen's script holds only the
// app's own code: it imports `react`, `react/jsx-runtime` and `@imp/app` from the runtime, and nothing else.
//
// esbuild-wasm builds it, in milliseconds and the same on every platform a release runs on, with no toolchain to
// install: Node's on a self-hosted host, and in Imp's cloud the Worker's own copy (cloud/src/esbuild.ts), so the
// builder is handed in as `build`. A version's script is kept by the hash of its app.tsx, so the shell asks for it again
// only when it changes.
import { createHash } from "node:crypto";
import {
  arr,
  compile,
  nul,
  num,
  obj,
  type Static,
  str,
  union,
} from "@earendil-works/pi-schema";
import type { BuildOptions, BuildResult, Plugin } from "esbuild-wasm";
import { SCREEN_LIBRARIES } from "../../../sdk/libraries.ts";

/** esbuild's `build`, from whichever esbuild-wasm the runtime loads. */
export type Esbuild = (options: BuildOptions) => Promise<BuildResult>;

/** What a screen may import, and the runtime's global that answers each (client/src/frame/runtime.tsx). */
const RUNTIME = new Map<string, string>(Object.entries(SCREEN_LIBRARIES));

const ALLOWED = [...RUNTIME.keys()]
  .flatMap((name) => (name === "react/jsx-runtime" ? [] : [`"${name}"`]))
  .join(", ");

/** The global the runtime keeps them on, and the one a screen's script puts its exports on. */
const RUNTIME_GLOBAL = "__impRuntime";
const SCREEN_GLOBAL = "__impScreen";

/** A version of an app's screen: the hash of its source, which names it, and its script. */
export type BuiltScreen = { readonly hash: string; readonly code: string };

/** A screen's source: its app.tsx, and its app.css when it has one. */
export type ScreenSource = {
  readonly "app.tsx": string;
  readonly "app.css"?: string | undefined;
};

/** The hash that names a screen's source: what the shell compares to know it changed. */
export const screenHash = (screen: ScreenSource) =>
  createHash("sha256")
    .update(
      screen["app.css"] === undefined
        ? screen["app.tsx"]
        : `${screen["app.tsx"]}\n/* app.css */\n${screen["app.css"]}`
    )
    .digest("hex")
    .slice(0, 16);

/** A script that puts the screen's app.css in the frame, in place of the version's before it. */
const cssScript = (css: string) =>
  `(() => { const style = document.querySelector("style[data-app]") ?? document.head.appendChild(document.createElement("style")); style.dataset.app = ""; style.textContent = ${JSON.stringify(css)}; })();\n`;

/** The namespace esbuild loads the frame's modules (React and the app kit) in. */
const NAMESPACE = "imp-runtime";

const imports: Plugin = {
  name: NAMESPACE,
  setup(screen) {
    screen.onResolve({ filter: /.*/ }, (args) =>
      RUNTIME.has(args.path)
        ? { path: args.path, namespace: NAMESPACE }
        : {
            errors: [
              {
                text: `app.tsx imports "${args.path}", but a screen may import only from ${ALLOWED}: the app kit has the controls and charts, and server.ts the data.`,
              },
            ],
          }
    );
    screen.onLoad({ filter: /.*/, namespace: NAMESPACE }, (args) => ({
      contents: `module.exports = globalThis.${RUNTIME_GLOBAL}.${RUNTIME.get(args.path) ?? ""};`,
      loader: "js",
    }));
  },
};

/** What esbuild throws when a build fails: its messages, each with where it is about. */
const failureSchema = obj(
  {
    errors: arr(
      obj(
        {
          text: str(),
          location: union([
            nul(),
            obj(
              { file: str(), line: num(), column: num(), lineText: str() },
              { open: true }
            ),
          ]),
        },
        { open: true }
      )
    ),
  },
  { open: true }
);

const failure = compile(failureSchema);

/** esbuild's messages as the agent reads them: where, what, and the line it is about. */
const said = (messages: Static<typeof failureSchema>["errors"]) =>
  messages
    .map(({ text, location }) =>
      location
        ? `${location.file}:${location.line}:${location.column + 1}: ${text}\n  ${location.lineText}`
        : text
    )
    .join("\n");

/** Whether a screen's source exports its component as the default, as the frame mounts it. */
const exportsDefault = (source: string) =>
  /\bexport\s+default\b|\bas\s+default\b/.test(source);

/** Builds an app's screen with `build`; throws what is wrong with it, by file and line, for the agent to fix. */
export async function buildScreen(
  build: Esbuild,
  id: string,
  screen: ScreenSource
): Promise<BuiltScreen> {
  const file = `apps/${id}/app.tsx`;
  const source = screen["app.tsx"];
  const css = screen["app.css"];

  if (!exportsDefault(source)) {
    throw new Error(
      `${file} must export its screen as the default: export default function Screen() { … }.`
    );
  }

  try {
    const result = await build({
      stdin: { contents: source, loader: "tsx", sourcefile: file },
      bundle: true,
      write: false,
      format: "iife",
      globalName: SCREEN_GLOBAL,
      jsx: "automatic",
      target: "es2022",
      logLevel: "silent",
      plugins: [imports],
    });

    return {
      hash: screenHash(screen),
      code: `${css === undefined ? "" : cssScript(css)}${(result.outputFiles ?? []).map((out) => out.text).join("\n")}`,
    };
  } catch (error) {
    const why = failure.check(error) ? said(error.errors) : String(error);

    throw new Error(`${file} does not build:\n${why}`, { cause: error });
  }
}

/**
 * The screens built with `build`, by their source's hash; each source is built once. `ready` are screens built before,
 * such as the cloud's copies of the apps Imp ships.
 */
export function screenCache(
  build: Esbuild,
  ready: readonly BuiltScreen[] = []
) {
  const built = new Map<string, Promise<BuiltScreen>>(
    ready.map((screen) => [screen.hash, Promise.resolve(screen)] as const)
  );

  return {
    /** The app's screen for this source, built now or kept from before; throws what is wrong with it. */
    async get(id: string, source: ScreenSource): Promise<BuiltScreen> {
      const hash = screenHash(source);
      let screen = built.get(hash);

      if (!screen) {
        screen = buildScreen(build, id, source);
        built.set(hash, screen);
        screen.catch(() => built.delete(hash));
      }

      return await screen;
    },
  };
}

export type ScreenCache = ReturnType<typeof screenCache>;

/**
 * A script that shows why a screen didn't build, in place of the screen: the frame's runtime shows the error it throws,
 * as it would one the screen threw itself.
 */
export const brokenScreen = (why: string): BuiltScreen => ({
  hash: screenHash({ "app.tsx": `broken:${why}` }),
  code: `throw new Error(${JSON.stringify(why)});`,
});
