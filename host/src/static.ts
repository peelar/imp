// The built web client (client/dist, which client/scripts/build.ts writes) as files to serve: the file at the path;
// else, for a page (a path with no file extension), index.html, from which the shell draws the route itself; else a
// plain 404. The build's scripts and styles sit under /build/, named by their content, and are cached for good; every
// other file changes with the release, so the browser asks again each time. An open shell reloads itself when the host
// it reconnects to runs another release (client/src/shell/app.tsx). The build's files and the public assets may be read
// from any origin: an app's screen runs in a frame with no origin of its own (frame.html), which loads its fonts from
// here, and a font is fetched across origins only where the server allows it. They are the same for everyone.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json"],
  [".wasm", "application/wasm"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".svg", "image/svg+xml"],
  [".ico", "image/x-icon"],
  [".ttf", "font/ttf"],
  [".woff2", "font/woff2"],
  [".webmanifest", "application/manifest+json"],
  [".txt", "text/plain; charset=utf-8"],
]);

/** Where the build keeps the files named by their content. */
const HASHED = `build${path.sep}`;

export type ClientRequest = {
  /** The built client's folder. */
  readonly dir: string;
  readonly pathname: string;
};

/** The headers a client file is served with. */
type FileHeaders = {
  "content-type": string;
  "cache-control": string;
  "access-control-allow-origin"?: string;
};

export type ClientFile =
  | {
      readonly found: true;
      readonly status: number;
      readonly headers: Readonly<FileHeaders>;
      readonly body: Buffer | string;
    }
  | { readonly found: false; readonly error: string };

/** The file at `asked`, if it is one. */
const fileAt = (asked: string) =>
  existsSync(asked) && !statSync(asked).isDirectory() ? asked : undefined;

/** The client's file for a path, or why there is none. */
export function clientFile({ dir, pathname }: ClientRequest): ClientFile {
  const root = path.normalize(dir);
  let decoded: string;

  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return { found: false, error: "not found" };
  }

  const asked = path.normalize(path.join(root, decoded));

  if (asked !== root && !asked.startsWith(root + path.sep)) {
    return { found: false, error: "not found" };
  }

  const shell = path.join(root, "index.html");

  if (!existsSync(shell)) {
    return { found: false, error: "the web client is not built" };
  }

  const file = fileAt(asked);

  // A file the build lacks (a browser's /favicon.ico, an old script) is a plain 404; every page is the shell's.
  if (!file && /\.[A-Za-z0-9]+$/.test(pathname)) {
    return { found: false, error: "not found" };
  }

  const served = file ?? shell;
  const within = path.relative(root, served);

  const shared =
    within.startsWith(HASHED) || within.startsWith(`assets${path.sep}`);

  const headers: FileHeaders = {
    "content-type":
      TYPES.get(path.extname(served)) ?? "application/octet-stream",
    "cache-control": within.startsWith(HASHED)
      ? "public, max-age=31536000, immutable"
      : "no-cache",
  };

  if (shared) {
    headers["access-control-allow-origin"] = "*";
  }

  return { found: true, status: 200, headers, body: readFileSync(served) };
}
