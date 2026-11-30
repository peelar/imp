// Signing in to ChatGPT, split from account.ts, which keeps the account's state: OpenAI's provider, one sign-in attempt
// at a time (OpenAI's page to allow Imp at, then the address the browser lands on, from the host's own callback or
// pasted by the person), and who the stored sign-in belongs to.
import { registerBunOAuthFlows } from "@earendil-works/pi-ai/bun-oauth";
import type { Models, Provider } from "@earendil-works/pi-ai/models";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { compile, nullable, obj, opt, str } from "@earendil-works/pi-schema";
import type { Account, HostId } from "./account.ts";

export const CHATGPT = "openai";

/** The name OpenAI shows the person for the app they allow, and in their ChatGPT settings. */
const APP_NAME = "Imp";

/**
 * OpenAI's provider with its Sign in with ChatGPT alone, for whoever starts the account to set: an OPENAI_API_KEY in
 * the environment is not a ChatGPT sign-in.
 */
export function chatgptProvider(): Provider {
  // pi-ai loads a sign-in through an import its module's URL names at run time, which a bundle (Imp's cloud Worker) has
  // no URL for; this registers the sign-ins pi-ai carries instead, in the copy of pi-ai the provider comes from.
  registerBunOAuthFlows();

  const provider = openaiProvider();
  const { oauth } = provider.auth;

  return { ...provider, auth: oauth ? { oauth } : {} };
}

/** Why a ChatGPT sign-in fails where the account signs in with a key alone. */
const KEY_ONLY = "This Imp connects to a model with an API key.";

type Interaction = Parameters<Models["login"]>[2];

/**
 * The claims read from a ChatGPT access token. A token carries many more, so every object is open, and any of these
 * may be absent or null; a token whose claims do not match says nothing about who signed in.
 */
const tokenClaims = compile(
  obj(
    {
      email: opt(nullable(str())),
      "https://api.openai.com/profile": opt(
        nullable(obj({ email: opt(nullable(str())) }, { open: true }))
      ),
      "https://api.openai.com/auth": opt(
        nullable(
          obj({ chatgpt_plan_type: opt(nullable(str())) }, { open: true })
        )
      ),
    },
    { open: true }
  )
);

/**
 * What sign-in attempts need: the models to sign in on, this Imp's installation as OpenAI knows it (none for an account
 * on a key alone), where to say how an attempt stands, and what takes over once the credential is stored.
 */
type Attempts = {
  readonly models: Models;
  readonly hostId: HostId | undefined;
  readonly set: (next: Partial<Account>) => void;
  readonly finished: () => Promise<void>;
};

/** ChatGPT's sign-in, one attempt at a time. A newer attempt, or `stop`, takes the account's state from an older one. */
export function signInAttempts({ models, hostId, set, finished }: Attempts) {
  let attempt: AbortController | undefined;

  /** Hands the waiting attempt the address the person pasted. */
  let paste: ((address: string) => void) | undefined;

  async function run(controller: AbortController) {
    if (!hostId) {
      throw new Error(KEY_ONLY);
    }

    const flow = signInFlow(
      controller.signal,
      (url) => {
        if (attempt === controller) {
          set({ status: "waiting", code: "", url });
        }
      },
      (take) => {
        paste = take;
      }
    );

    await models.login(CHATGPT, "oauth", flow, {
      getDeviceId: hostId,
      agentName: APP_NAME,
    });

    if (attempt === controller) {
      await finished();
    }
  }

  return {
    start() {
      const controller = new AbortController();

      attempt = controller;
      set({ status: "starting", code: "", url: "", error: "" });

      // Nobody waits for a sign-in: the person may take minutes, and its outcome is the account's state.
      run(controller).catch((cause: unknown) => {
        if (attempt !== controller) {
          return;
        }

        if (controller.signal.aborted) {
          set({ status: "signedOut", code: "", url: "" });
        } else {
          const error = failure(cause);

          console.error(`signin: ${error}`);
          set({ status: "failed", code: "", url: "", error });
        }
      });
    },

    /** Hands the waiting attempt the address the person pasted. Answers why not, or "". */
    finish(address: string) {
      if (!paste) {
        return "Start signing in to ChatGPT first.";
      }

      paste(address.trim());
      paste = undefined;

      return "";
    },

    stop() {
      attempt?.abort();
      attempt = undefined;
      paste = undefined;
    },
  };
}

/**
 * The sign-in's side of an attempt: it hands over the page to allow Imp at, then waits for the address the person
 * pastes (`waiting` hands over what takes it), unless the browser reaches this host's own callback first.
 */
function signInFlow(
  signal: AbortSignal,
  opened: (url: string) => void,
  waiting: (take: (address: string) => void) => void
): Interaction {
  return {
    signal,
    async prompt(prompt) {
      // The only question this flow asks is for the address the browser landed on.
      if (prompt.type !== "manual_code") {
        throw new Error(`Unexpected sign-in question: ${prompt.message}`);
      }

      return await new Promise<string>((resolve, reject) => {
        waiting(resolve);
        prompt.signal?.addEventListener("abort", () => {
          reject(new Error("Login cancelled"));
        });
      });
    },
    notify(event) {
      if (event.type === "auth_url") {
        opened(event.url);
      }
    },
  };
}

/**
 * Why a sign-in failed, for the person. When the host cannot reach ChatGPT, Node's fetch says only "fetch failed" and
 * keeps the reason in its cause: a name that does not resolve, a refused connection, a timeout, a certificate.
 */
function failure(cause: unknown): string {
  if (!(cause instanceof Error)) {
    return String(cause);
  }

  const why = cause.cause;

  if (cause.message !== "fetch failed" || !(why instanceof Error)) {
    return cause.message;
  }

  // A connection refused at every address is an AggregateError with no message of its own, only a code.
  const code = "code" in why ? String(why.code) : "";

  return `The host could not reach ChatGPT: ${why.message || code || why.name}`;
}

/** Who the stored ChatGPT credential belongs to, from its access token's claims. */
export async function identity(
  models: Models
): Promise<{ email: string; plan: string } | undefined> {
  try {
    const token = (await models.getAuth(CHATGPT))?.auth.apiKey;

    if (!token) {
      return undefined;
    }

    const claims: unknown = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf-8")
    );

    if (!tokenClaims.check(claims)) {
      return undefined;
    }

    return {
      email:
        claims["https://api.openai.com/profile"]?.email ?? claims.email ?? "",
      plan: claims["https://api.openai.com/auth"]?.chatgpt_plan_type ?? "",
    };
  } catch {
    // No credential that can be read, or a token that is not a JWT: the account is signed in, but to nobody we can name.
    return undefined;
  }
}
