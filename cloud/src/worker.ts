// Imp's cloud Worker: the one door to every person's Imp. It serves Better Auth's routes under /api/auth, a sign-in
// page to anyone who has not signed in, and sends every other request to the signed-in person's own Imp object.
import { auth, type AuthEnv } from "./auth.ts";
import { ACCOUNT_HEADER, Imp } from "./imp.ts";

export { Imp };

type Env = AuthEnv & { readonly IMP: DurableObjectNamespace<Imp> };

const SIGN_IN = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in to Imp</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; }
  main { max-width: 22rem; padding: 2rem; }
  button { font: inherit; padding: 0.6rem 1rem; border-radius: 8px; border: 1px solid #ccc; background: #fff; cursor: pointer; }
  p.error { color: #b42318; }
</style>
<main>
  <h1>Imp</h1>
  <p>Sign in to open your Imp. Each person sees only their own.</p>
  <button id="google">Continue with Google</button>
  <p class="error" id="error" hidden></p>
</main>
<script>
  const error = document.getElementById("error");
  const said = new URLSearchParams(location.search).get("error");
  if (said) { error.textContent = said.replaceAll("_", " "); error.hidden = false; }
  document.getElementById("google").addEventListener("click", async () => {
    const response = await fetch("/api/auth/sign-in/social", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: "google", callbackURL: "/", errorCallbackURL: "/" }),
    });
    const { url } = await response.json();
    if (url) location.href = url;
  });
</script>
</html>`;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const signIn = auth(env);

    if (pathname.startsWith("/api/auth/")) {
      return await signIn.handler(request);
    }

    const session = await signIn.api.getSession({ headers: request.headers });

    if (!session) {
      return pathname.startsWith("/api/")
        ? Response.json({ error: "Sign in to Imp first." }, { status: 401 })
        : new Response(SIGN_IN, {
            headers: { "content-type": "text/html; charset=utf-8" },
          });
    }

    const headers = new Headers(request.headers);

    headers.set(ACCOUNT_HEADER, session.user.id);

    return await env.IMP.getByName(session.user.id).fetch(
      new Request(request, { headers })
    );
  },
} satisfies ExportedHandler<Env>;
