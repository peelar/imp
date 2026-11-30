// The model account the agent runs on: a ChatGPT plan, or a key for an OpenAI-compatible API (api-key.ts). An account
// handed no ChatGPT models runs on a key alone, and a ChatGPT sign-in fails there and says to use a key.
//
// ChatGPT: OpenAI's Sign in with ChatGPT for apps (developers.openai.com/siwc), whose token reaches the model at
// api.openai.com and draws on the person's plan. The shell opens OpenAI's page to allow Imp, which then sends the
// browser to a callback on 127.0.0.1. On the computer the host runs on, the host's own callback takes it; anywhere else
// (a phone on the tailnet, Imp's cloud) the page doesn't load, and the person pastes its address into the shell.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Models, MutableModels } from "@earendil-works/pi-ai/models";
import { compile, obj, str } from "@earendil-works/pi-schema";
import { readKept } from "../datadir/datadir.ts";
import type { Topics } from "../live/live.ts";
import {
  API,
  type ApiSettings,
  signInWithKey,
  signOutOfKey,
  storedApiKey,
} from "./api-key.ts";
import { chatgptChoice } from "./fallback.ts";
import { CHATGPT, identity, signInAttempts } from "./signin.ts";

// What the other parts of the host use of this context's inner files (scripts/boundaries.ts).
export { credentialStore, openCredentialStore } from "./credentials.ts";

export { API } from "./api-key.ts";

export { accountCalls } from "./shell.ts";

export { CHATGPT, chatgptProvider } from "./signin.ts";

export const TOPIC = "account";

export type Account = {
  /**
   * "checking", "signedOut", "starting", "waiting" (for the person to allow Imp at `url`, and paste the address their
   * browser landed on unless this host took it), "signedIn", or "failed".
   */
  status: string;
  /** A code to enter at `url`: none for ChatGPT, whose page needs none. A Mac app from before reads it. */
  code: string;
  url: string;
  error: string;
  email: string;
  plan: string;
  /** What it is signed in with: "chatgpt" or "apiKey" ("" while signed out). */
  kind: string;
  /** An API key's address, and the model the agent runs on. */
  baseUrl: string;
  model: string;
  /** The models the person can choose between, best first: a ChatGPT sign-in's, when there is more than one. */
  models: string[];
};

/** A model the agent runs on. */
export type ModelRef = { readonly provider: string; readonly modelId: string };

const SIGNED_OUT: Account = {
  status: "signedOut",
  code: "",
  url: "",
  error: "",
  email: "",
  plan: "",
  kind: "",
  baseUrl: "",
  model: "",
  models: [],
};

/** Choosing a ChatGPT model where there are none. */
const noChatgpt = (id: string) => `Imp doesn't run on ${id}.`;

const withKey = ({ baseUrl, model }: ApiSettings): Account => ({
  ...SIGNED_OUT,
  status: "signedIn",
  kind: "apiKey",
  baseUrl,
  model,
});

/** The ChatGPT model the person chose, in DATA_DIR/model.json. */
const choiceJson = compile(obj({ chatgpt: str() }));

/** ChatGPT serves only the models an account's plan covers, so the account moves down these until one answers. */
export const CHATGPT_MODELS: readonly string[] = [
  "gpt-6.1-sol",
  "gpt-6-sol",
  "gpt-6-luna",
];

/** This Imp's installation as OpenAI knows it (`ext_agent_host_id`): one UUID, made once and kept. */
export type HostId = () => string;

/** The installation ID in `dataDir`'s chatgpt-host-id, as a self-hosted host keeps it. */
export const hostIdFile =
  (dataDir: string): HostId =>
  () => {
    const file = path.join(dataDir, "chatgpt-host-id");
    const kept = existsSync(file) ? readFileSync(file, "utf-8").trim() : "";

    if (/^[0-9a-f-]{36}$/.test(kept)) {
      return kept;
    }

    const made = randomUUID();

    writeFileSync(file, made);

    return made;
  };

/** Where the ChatGPT model the person chose is kept: "" when they chose none. */
export type ModelChoice = {
  readonly read: () => string;
  readonly write: (id: string) => void;
};

/** The ChatGPT model the person chose, in `dataDir`'s model.json, as a self-hosted host keeps it. */
export const choiceFile = (dataDir: string): ModelChoice => {
  const file = path.join(dataDir, "model.json");

  return {
    read: () => readKept(file, choiceJson, console.error)?.chatgpt ?? "",
    write(id) {
      writeFileSync(file, JSON.stringify({ chatgpt: id }));
    },
  };
};

/**
 * `chatgptAccount` names the models a ChatGPT sign-in runs on, best first: the person chooses one, and it moves down
 * them as ChatGPT refuses one (fallback.ts). Without it the account signs in with an API key only. An API key names
 * its own model.
 */
export function modelAccount(
  models: MutableModels,
  topics: Topics,
  chatgptAccount?: ChatgptAccount
) {
  let state: Account = { ...SIGNED_OUT, status: "checking" };

  const chatgpt = chatgptAccount
    ? chooseChatgptModel(models, topics, chatgptAccount)
    : undefined;

  const set = (next: Partial<Account>) => {
    state = { ...state, ...next };
    topics.changed(TOPIC);
  };

  const ready = stored(models, chatgpt !== undefined).then(set);

  const attempts = signInAttempts({
    models,
    hostId: chatgptAccount?.hostId,
    set,
    async finished() {
      set(await signedIn(models));
    },
  });

  return {
    ready,
    state: () => withChoice(state, chatgpt),
    /** The model the agent runs on, once signed in. */
    model(): ModelRef | undefined {
      if (state.status !== "signedIn") {
        return undefined;
      }

      return {
        provider: state.kind === "apiKey" ? API : CHATGPT,
        modelId: withChoice(state, chatgpt).model,
      };
    },
    /** Whether the agent can run: a model account is stored. */
    async usable() {
      await ready;

      return state.status === "signedIn";
    },

    start() {
      if (
        state.status === "starting" ||
        state.status === "waiting" ||
        state.status === "signedIn"
      ) {
        return;
      }

      attempts.start();
    },

    /**
     * Finishes the waiting sign-in with the address the person's browser landed on after they allowed Imp. Answers why
     * not, or "": a wrong address fails the sign-in, which says why.
     */
    finish(address: string) {
      return state.status === "waiting"
        ? attempts.finish(address)
        : "Start signing in to ChatGPT first.";
    },

    /** Runs a ChatGPT sign-in on one of its models from now on, and after a restart. Answers why not, or "". */
    chooseModel: chatgpt?.choose ?? noChatgpt,

    /** Signs in with an API key, once the API takes it. Answers why not, or "". */
    async useKey(input: ApiSettings) {
      await ready;

      if (state.status === "signedIn") {
        return "Sign out first.";
      }

      const result = await signInWithKey(models, input);

      if (!result.ok) {
        return result.error;
      }

      // A ChatGPT sign-in still waiting is dropped: the agent runs on one account.
      attempts.stop();
      set(withKey(result.settings));

      return "";
    },

    cancel() {
      attempts.stop();

      if (state.status !== "signedIn") {
        set({ status: "signedOut", code: "", url: "", error: "" });
      }
    },

    async signOut() {
      attempts.stop();
      await (chatgpt && models.logout(CHATGPT));
      await signOutOfKey(models);
      set(SIGNED_OUT);
    },
  };
}

export type ModelAccount = ReturnType<typeof modelAccount>;

/** What a ChatGPT sign-in shows of its models: the one the agent runs on, and the ones to choose from. */
const withChoice = (
  state: Account,
  chatgpt: ReturnType<typeof chooseChatgptModel> | undefined
): Account =>
  state.kind === "chatgpt" && chatgpt
    ? { ...state, model: chatgpt.current(), models: chatgpt.offered() }
    : state;

/**
 * What a ChatGPT sign-in needs: the models it runs on, best first, where the one the person chose is kept, and this
 * Imp's installation ID.
 */
export type ChatgptAccount = {
  readonly ids: readonly string[];
  readonly choice: ModelChoice;
  readonly hostId: HostId;
};

/**
 * Puts the ChatGPT provider, which whoever starts the host sets (server.ts, scripts/test-host.ts), in `models` again
 * with its fallback over `ids` (fallback.ts), and answers which of them the agent runs on: the one the person chose,
 * when it is still one of them, else the best.
 */
function chooseChatgptModel(
  models: MutableModels,
  topics: Topics,
  { ids, choice }: ChatgptAccount
) {
  const provider = models.getProvider(CHATGPT);

  if (!provider) {
    throw new Error(`The ${CHATGPT} provider is not set`);
  }

  const chatgpt = chatgptChoice(provider, ids, () => {
    topics.changed(TOPIC);
  });

  models.setProvider(chatgpt.provider);

  const chosen = choice.read();

  if (ids.includes(chosen)) {
    chatgpt.choose(chosen);
  }

  return {
    current: chatgpt.current,
    /** The models the person can choose between: none when there is only one. */
    offered: () => (ids.length > 1 ? [...ids] : []),
    /** Runs the agent on `id` from now on, and after a restart. Answers why not, or "". */
    choose: (id: string) => {
      if (!ids.includes(id)) {
        return `Imp doesn't run on ${id}.`;
      }

      choice.write(id);
      chatgpt.choose(id);
      topics.changed(TOPIC);

      return "";
    },
  };
}

/** The account stored when the host starts. A stored ChatGPT sign-in wins over a stored key. */
async function stored(
  models: MutableModels,
  chatgpt: boolean
): Promise<Account> {
  if (chatgpt && (await hasCredential(models))) {
    return await signedIn(models);
  }

  const key = await storedApiKey(models);

  return key ? withKey(key) : SIGNED_OUT;
}

/** Whether a ChatGPT credential is stored. A store that cannot be read counts as none: the person signs in again. */
async function hasCredential(models: Models): Promise<boolean> {
  try {
    return Boolean(await models.checkAuth(CHATGPT));
  } catch {
    return false;
  }
}

async function signedIn(models: Models): Promise<Account> {
  const who = await identity(models);

  return {
    ...SIGNED_OUT,
    status: "signedIn",
    kind: "chatgpt",
    email: who?.email ?? "",
    plan: who?.plan ?? "",
  };
}
