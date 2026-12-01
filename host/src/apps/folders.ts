// An app on disk: a folder of three files (app.json, app.tsx, server.ts) named by the app's id, and app.css when its
// screen has a look of its own, in the design system's tokens (studio/look.ts).
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { compile, obj, opt, str } from "@earendil-works/pi-schema";

/**
 * Names the shell's own sources and calls start with (see shell-api.ts), so no app may take them as its id: the
 * shell's `chatSend` would otherwise also name the chat app's `send`.
 */
const RESERVED = new Set([
  "chat",
  "routines",
  "account",
  "shell",
  "apps",
  "machine",
  "computer",
  // The person's Mac (mac/): the folders they shared and the imp's requests to it.
  "mac",
  "build",
  // The Mac app's own update sources (client/app.ts).
  "update",
  "version",
  "settings",
  "memory",
  "secrets",
  "backup",
  "connections",
  "flags",
  "assistants",
  "tricks",
  "directory",
]);

/** App ids: lowercase letters and digits, so `todosSetDone` splits into the app and its operation. */
export const APP_ID = /^[a-z][a-z0-9]*$/;

export const APP_FILES = ["app.json", "app.tsx", "server.ts"] as const;

/** The file an app's screen may keep its own layout in, beside the three every app has. */
export const APP_CSS = "app.css";

/** The files of an app's folder: the three every app has, and app.css when its screen has one. */
export type AppFiles = Readonly<Record<(typeof APP_FILES)[number], string>> & {
  readonly [APP_CSS]?: string;
};

/** An app's files by name, as a folder holds them: app.css only when there is one. */
export const appFileEntries = (
  files: AppFiles
): (readonly [string, string])[] => [
  ...APP_FILES.map((name) => [name, files[name]] as const),
  ...(files[APP_CSS] === undefined ? [] : [[APP_CSS, files[APP_CSS]] as const]),
];

/** An app's files with app.css only when it says something. */
export const withCss = (
  files: Readonly<Record<(typeof APP_FILES)[number], string>>,
  css: string | undefined
): AppFiles =>
  css === undefined || css.trim() === "" ? files : { ...files, [APP_CSS]: css };

export type AppInfo = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** The app's icon in the shell, a `symbol:` source. */
  readonly symbol: string;
  /** The app's engraved cover in the shell, a client asset path such as "assets/art/todos.jpg"; "" for none. */
  readonly cover: string;
  /**
   * Whether its server.ts and app.json are Imp's (`"server": "imp"` in app.json): an app Imp ships whose screen is
   * the person's to change, and whose server code Imp's updates replace (studio/code.ts).
   */
  readonly impServer: boolean;
  readonly files: AppFiles;
  /** server.ts without its types: what the worker runs. */
  readonly code: string;
  readonly hash: string;
};

const appJson = compile(
  obj(
    {
      id: str(),
      name: opt(str()),
      description: opt(str()),
      symbol: opt(str()),
      cover: opt(str()),
      server: opt(str()),
    },
    { open: true }
  )
);

/** Where an app's draft runs. */
export const draftSlot = (id: string) => `${id}~draft`;

/** Where a version is tried before it becomes the draft. */
export const checkSlot = (id: string) => `${id}~check`;

/** The topic the app's open views listen to: anything that may change what the app answers tells it. */
export const appTopic = (id: string) => `app:${id}`;

/** The topic that changes when a version loads or stops, which may change the operations the apps offer. */
export const OPERATIONS_TOPIC = "apps:operations";

const why = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

/** server.ts without its types: Node's own stripping on a self-hosted host, esbuild-wasm's in Imp's cloud. */
export type StripTypes = (source: string) => string | Promise<string>;

const nodeStrip = (source: string) =>
  stripTypeScriptTypes(source, { mode: "strip" });

/** An app from its files, with server.ts stripped by `strip`; throws with what to fix when app.json or server.ts is wrong. */
export async function appInfoWith(
  strip: StripTypes,
  files: AppFiles,
  id: string
): Promise<AppInfo> {
  const meta = readAppJson(files["app.json"], id);

  let code: string;

  try {
    code = await strip(files["server.ts"]);
  } catch (error) {
    throw new Error(`apps/${id}/server.ts does not parse: ${why(error)}`, {
      cause: error,
    });
  }

  return described({ files, id, meta, code });
}

/** An app from its files; throws with what to fix when app.json or server.ts is wrong. */
export function appInfo(files: AppFiles, id: string): AppInfo {
  const meta = readAppJson(files["app.json"], id);
  let code: string;

  try {
    code = nodeStrip(files["server.ts"]);
  } catch (error) {
    throw new Error(`apps/${id}/server.ts does not parse: ${why(error)}`, {
      cause: error,
    });
  }

  return described({ files, id, meta, code });
}

/** The app its checked app.json and its server code describe. */
const described = ({
  files,
  id,
  meta,
  code,
}: {
  readonly files: AppFiles;
  readonly id: string;
  readonly meta: ReturnType<typeof readAppJson>;
  readonly code: string;
}): AppInfo => ({
  id,
  name: meta.name === undefined || meta.name === "" ? id : meta.name,
  description: meta.description ?? "",
  symbol: meta.symbol?.startsWith("symbol:")
    ? meta.symbol
    : "symbol:icon.layers",
  cover: meta.cover && /^assets\/[\w/.-]+$/.test(meta.cover) ? meta.cover : "",
  impServer: meta.server === "imp",
  files,
  code,
  hash: createHash("sha256").update(code).digest("hex").slice(0, 16),
});

function readAppJson(text: string, id: string) {
  let meta: unknown;

  try {
    meta = JSON.parse(text);
  } catch (error) {
    throw new Error(`apps/${id}/app.json is not JSON: ${why(error)}`, {
      cause: error,
    });
  }

  const checked = appJson.validate(meta);

  if (!checked.ok) {
    const problems = checked.errors.map(
      (error) => `${error.path || "app.json"}: ${error.message}`
    );

    throw new Error(
      `apps/${id}/app.json must be an object with the texts id, name, description, symbol and cover: ${problems.join("; ")}.`
    );
  }

  if (checked.value.id !== id || !APP_ID.test(id) || RESERVED.has(id)) {
    throw new Error(
      `apps/${id}/app.json's id must be "${id}", the folder's name: lowercase letters and digits, and not ${[...RESERVED].join(", ")}.`
    );
  }

  return checked.value;
}

/**
 * The screen of a version kept from before screens were React (an app.contract and no app.tsx): it still runs, and says
 * so, until the imp writes the app's screen again. Its data and operations are untouched.
 */
const OLD_SCREEN = `import { Callout, Page, Text } from "@imp/app";

export default function Screen() {
  return (
    <Page>
      <Callout tone="accent">
        <Text>This app's screen was made for an older Imp. Its data is safe: ask your imp to rebuild its screen.</Text>
      </Callout>
    </Page>
  );
}
`;

/** The files of the app folder at `folder`. */
export const readAppFiles = (folder: string): AppFiles => {
  const screen = path.join(folder, "app.tsx");
  const css = path.join(folder, APP_CSS);

  return withCss(
    {
      "app.json": readFileSync(path.join(folder, "app.json"), "utf-8"),
      "app.tsx": existsSync(screen)
        ? readFileSync(screen, "utf-8")
        : OLD_SCREEN,
      "server.ts": readFileSync(path.join(folder, "server.ts"), "utf-8"),
    },
    existsSync(css) ? readFileSync(css, "utf-8") : undefined
  );
};

/** Reads every app folder under `dir`. */
export function readApps(dir: string): AppInfo[] {
  if (!existsSync(dir)) {
    return [];
  }

  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? [appInfo(readAppFiles(path.join(dir, entry.name)), entry.name)]
      : []
  );
}
