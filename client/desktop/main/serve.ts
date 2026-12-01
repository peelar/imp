// The Mac app's page comes from `app://imp`: the renderer it carries (client/dist, built with the app), and under /api/
// the host it was given, which the main process reaches for the page with the session it keeps with Imp's cloud
// (cloud.ts). So the page talks to its own origin exactly as on the web (client/src/app/live.ts), never holds the
// session, and never assumes where the host runs: today the address the person saved, later a host this app starts
// itself on a loopback port, which only changes what `host()` answers.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { net, protocol, session } from "electron";
import { sessionHeader } from "./cloud.ts";
import { report } from "./links.ts";

const SCHEME = "app";
export const ORIGIN = `${SCHEME}://imp`;

const TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json"],
  [".webmanifest", "application/manifest+json"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".svg", "image/svg+xml"],
  [".ttf", "font/ttf"],
  [".woff2", "font/woff2"],
  [".txt", "text/plain; charset=utf-8"],
  [".map", "application/json"],
]);

/** Must run before the app is ready: `app:` is a standard, secure scheme that may fetch and stream. */
export function registerScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true,
      },
    },
  ]);
}

/**
 * A file of the renderer, or index.html for a page, from which the shell draws the route itself. A page also gets a
 * policy that lets it frame only itself and `host`: the page's own policy (client/scripts/build.ts) allows any web
 * address, since on the web it can't know where the Mac app's host is, and the browser keeps to both.
 */
async function rendererFile(dir: string, pathname: string, host: string) {
  let decoded: string;

  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return new Response("not found", { status: 400 });
  }

  const root = path.normalize(dir);
  const asked = path.normalize(path.join(root, decoded));

  if (asked !== root && !asked.startsWith(root + path.sep)) {
    return new Response("not found", { status: 404 });
  }

  const page = !/\.[A-Za-z0-9]+$/.test(pathname);
  const file = page ? path.join(root, "index.html") : asked;

  try {
    const body = await readFile(file);

    const headers = new Headers({
      "content-type":
        TYPES.get(path.extname(file)) ?? "application/octet-stream",
      "access-control-allow-origin": "*",
    });

    if (page) {
      headers.set("content-security-policy", `frame-src 'self' ${host}`.trim());
    }

    return new Response(body, { headers });
  } catch {
    return new Response("not found", { status: 404 });
  }
}

/** The host's answer to a request the page made of /api/, with the session for that host and nothing of the page's. */
async function toHost(host: string, request: Request, url: URL) {
  if (host === "") {
    return Response.json({ error: "No host yet." }, { status: 503 });
  }

  const headers = new Headers();

  for (const name of ["content-type", "accept", "last-event-id"]) {
    const value = request.headers.get(name);

    if (value !== null) {
      headers.set(name, value);
    }
  }

  for (const [name, value] of Object.entries(await sessionHeader(host))) {
    headers.set(name, value);
  }

  const body =
    request.method === "GET" || request.method === "HEAD"
      ? undefined
      : await request.arrayBuffer();

  try {
    return await net.fetch(`${host}${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body,
      // An SSE stream is open for as long as the page keeps it; the page aborts it.
      signal: request.signal,
    });
  } catch (cause) {
    return Response.json(
      { error: `The host could not be reached: ${String(cause)}` },
      { status: 502 }
    );
  }
}

/** Whether `url` is the host's computer screen page, its noVNC modules, or its screen WebSocket. */
function isComputerScreen(url: string, host: string) {
  if (host === "") {
    return false;
  }

  const parsed = URL.parse(url);
  const target = URL.parse(host);

  if (!parsed || !target || parsed.host !== target.host) {
    return false;
  }

  return (
    parsed.pathname === "/computer/screen" ||
    parsed.pathname.startsWith("/computer/") ||
    parsed.pathname === "/api/computer/screen"
  );
}

async function attachComputerAuth(
  current: string,
  headers: Record<string, string>
) {
  try {
    const auth = await sessionHeader(current);

    return { ...headers, ...auth };
  } catch {
    return headers;
  }
}

/**
 * Attaches the Mac app's cloud session header to the computer screen iframe and its noVNC WebSocket so the Mac app can
 * frame Imp's cloud computer inline, just like a self-hosted host, without ever exposing the token to the page.
 */
function authenticateComputer(host: () => string) {
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const current = host();

    if (!isComputerScreen(details.url, current)) {
      callback({ requestHeaders: details.requestHeaders });

      return;
    }

    const apply = async () => {
      const requestHeaders = await attachComputerAuth(
        current,
        details.requestHeaders
      );

      callback({ requestHeaders });
    };

    apply().catch(report);
  });
}

export function serveApp(dir: string, host: () => string) {
  authenticateComputer(host);
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);

    if (url.host !== "imp") {
      return new Response("not found", { status: 404 });
    }

    return url.pathname.startsWith("/api/")
      ? await toHost(host(), request, url)
      : await rendererFile(dir, url.pathname, host());
  });
}
