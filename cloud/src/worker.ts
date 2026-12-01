// Imp's cloud Worker: the one door to every person's Imp. It serves Better Auth's routes under /api/auth, the landing
// page (landing.ts) to anyone who has not signed in, with the build's fonts, art and icons it is drawn from, the Mac
// app's installer and the page that signs the Mac app in (/mac), the page an app's screen runs in, the shell's web
// build to whoever has signed in, and sends every other request under /api to the signed-in person's own Imp object.
// Every request runs it before the build's files, so the shell itself is only for people signed in.
import { auth, type AuthEnv, MAC_PAGE } from "./auth.ts";
import { ACCOUNT_HEADER, EMAIL_HEADER, type Imp } from "./imp.ts";
import { landing, macPage } from "./landing.ts";

export { Imp } from "./imp.ts";

type Env = AuthEnv & {
  readonly IMP: DurableObjectNamespace<Imp>;
  /** The shell's web build (client/dist), when the deploy carried one. */
  readonly ASSETS?: Fetcher;
};

/**
 * A file of the shell's web build. A path that is no file is one of the shell's pages, which it draws from index.html,
 * as a self-hosted host serves it (host/src/static.ts).
 */
async function shellFile(request: Request, assets: Fetcher | undefined) {
  if (!assets) {
    return new Response("This deploy carries no web build of the shell.", {
      status: 503,
    });
  }

  const url = new URL(request.url);
  const file = await assets.fetch(request);

  if (
    file.status !== 404 ||
    request.method !== "GET" ||
    /\.[A-Za-z0-9]+$/.test(url.pathname)
  ) {
    return file;
  }

  // The binding's own name for index.html: it answers a request for the file itself with a redirect to "/".
  return await assets.fetch(new URL("/", url));
}

/**
 * The build's files anyone may load, from any origin: the fonts, art and icons the landing page is drawn from, and the
 * page an app's screen runs in with its scripts (frame.html, build/). An app's frame has no origin of its own, so it
 * sends no cookie, and a font crosses origins only where the server allows it. They are the open shell's own files,
 * the same for everyone, and nothing personal.
 */
const PUBLIC_FILES =
  /^\/(?:assets\/(?:fonts|art|icons)\/|build\/|frame\.html$)/;

/** A public file, readable from an app's frame. A response a binding answered has fixed headers, so it is copied. */
async function publicFile(request: Request, assets: Fetcher) {
  const url = new URL(request.url);

  // The binding answers a request for frame.html with a redirect to /frame, which is the shell's.
  const answer = await assets.fetch(
    url.pathname === "/frame.html" ? new URL("/frame", url) : request
  );

  const file = new Response(answer.body, answer);

  file.headers.set("access-control-allow-origin", "*");

  return file;
}

/** Where the Mac installer is kept, and the repository whose releases it installs. */
const REPO = "peelar/imp";
const MAC_INSTALLER = `https://raw.githubusercontent.com/${REPO}/main/scripts/install-mac.sh`;

/**
 * `curl -fsSL https://<this cloud>/install-mac.sh | sh` installs the Mac app, already pointed at this cloud, as a
 * self-hosted host serves it (host/src/http.ts). The Worker carries no copy of the script, so it reads the
 * repository's.
 */
async function macInstaller(origin: string) {
  const script = await fetch(MAC_INSTALLER);

  if (!script.ok) {
    return new Response("The Mac installer could not be read. Try again.", {
      status: 502,
    });
  }

  const text = await script.text();

  return new Response(
    text.replaceAll("__IMP_HOST__", origin).replaceAll("__IMP_REPO__", REPO),
    {
      headers: {
        "content-type": "text/x-shellscript; charset=utf-8",
        "cache-control": "no-store",
      },
    }
  );
}

/**
 * The response with the cookies Better Auth set while it read the session: the signed copy of the session it keeps
 * (auth.ts), a longer life for an active one, or clearing an ended one. A response a binding answered has fixed
 * headers, so it is copied.
 */
function withCookies(response: Response, set: Headers) {
  const cookies = set.getSetCookie();

  if (cookies.length === 0) {
    return response;
  }

  const copy = new Response(response.body, response);

  for (const cookie of cookies) {
    copy.headers.append("set-cookie", cookie);
  }

  return copy;
}

/** What a signed-in person, or someone not signed in, gets for a request past sign-in and the public files. */
async function bySession(
  request: Request,
  env: Env,
  session: ReturnType<typeof auth>["$Infer"]["Session"] | null
): Promise<Response> {
  const { pathname } = new URL(request.url);
  const { origin } = new URL(env.IMP_CLOUD_URL);

  if (pathname === MAC_PAGE) {
    return new Response(macPage(session !== null), {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  if (!session) {
    return pathname.startsWith("/api/")
      ? Response.json({ error: "Sign in to Imp first." }, { status: 401 })
      : new Response(landing(origin), {
          headers: { "content-type": "text/html; charset=utf-8" },
        });
  }

  if (!pathname.startsWith("/api/")) {
    return await shellFile(request, env.ASSETS);
  }

  // The screen's WebSocket only from the cloud's own pages: a browser sends another site's socket the cookie too.
  if (
    pathname === "/api/computer/screen" &&
    request.headers.get("origin") !== origin
  ) {
    return Response.json({ error: "Not from this site." }, { status: 403 });
  }

  const headers = new Headers(request.headers);

  headers.set(ACCOUNT_HEADER, session.user.id);
  headers.set(EMAIL_HEADER, session.user.email);

  return await env.IMP.getByName(session.user.id).fetch(
    new Request(request, { headers })
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const signIn = auth(env);

    if (pathname.startsWith("/api/auth/")) {
      return await signIn.handler(request);
    }

    if (PUBLIC_FILES.test(pathname) && env.ASSETS) {
      return await publicFile(request, env.ASSETS);
    }

    const { origin } = new URL(env.IMP_CLOUD_URL);

    if (pathname === "/install-mac.sh") {
      return await macInstaller(origin);
    }

    const { headers: set, response: session } = await signIn.api.getSession({
      headers: request.headers,
      returnHeaders: true,
    });

    return withCookies(await bySession(request, env, session), set);
  },
} satisfies ExportedHandler<Env>;
