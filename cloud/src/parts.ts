// The parts of one person's Imp that run in the cloud today, put together on their Durable Object's storage: the
// model account (an API key only), the Pi Durable harness and the conversations, and what the shell reads and changes
// of them. The host's own contexts do the work; this file hands them the object's storage instead of a data directory.
// What the cloud does not run yet (apps, the computer, secrets) the shell reads as empty, and as the cloud's
// edition it leaves out what would offer them (client/host.contract, `edition`; docs/cloud.md).
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import {
  createRegistry,
  defineExtension,
  Harness,
  section,
  type Wake,
} from "@earendil-works/pi-durable";
import { openDurableObjectSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/cloudflare";
import {
  API,
  accountCalls,
  credentialStore,
  modelAccount,
  type ModelAccount,
  TOPIC as ACCOUNT,
} from "../../host/src/account/account.ts";
import {
  chatCalls,
  chatSource,
  openChats,
} from "../../host/src/chats/chats.ts";
import {
  type Answer,
  type Call,
  type LiveSource,
  Topics,
} from "../../host/src/live/live.ts";
import {
  knowledgeGraph,
  memoryCalls,
  type MemoryProvider,
  TOPIC as MEMORY,
} from "../../host/src/memory/memory.ts";
import { objectGraph } from "./graph.ts";
import { objectIndex, objectSql } from "./storage.ts";

const context = BACKGROUND_CONTEXT;

/** The release the shell shows in Settings. */
const VERSION = "cloud";

const PREAMBLE =
  "You are Imp, the user's own imp: a small, clever, loyal helper that runs their errands in the Imp app. In Imp's cloud you have no computer of your own yet, so you answer in words only. Keep answers short.";

/** The model a conversation is made with before the person connects one; their key's model replaces it. */
const NO_MODEL = { provider: API, modelId: "" };

/** What Settings shows of the parts the cloud does not run yet, in the shapes client/host.contract names. */
const NOT_YET = {
  computer: {
    kind: "none",
    status: "none",
    error: "",
    name: "",
    size: "",
    device: "",
    containerAvailable: false,
    containerProblem: "",
    cloudAvailable: false,
    sizes: [],
    devices: [],
    tailnetError: "",
    setupPrompt: "",
  },
  secrets: {
    status: "ready",
    error: "",
    secrets: [],
    requests: [],
    uses: [],
    services: [],
  },
  backup: {
    git: false,
    status: "off",
    repo: "",
    error: "",
    versions: 0,
    synced: false,
  },
  connections: [],
  mcpServers: [],
  tricks: [],
  routines: [],
  notices: [],
  flags: [],
  assistants: [],
  introduceApps: false,
  version: VERSION,
  edition: "cloud",
} satisfies Record<string, Answer>;

/** The shell's live sources, by the names client/app.ts opens. */
function sources(
  account: ModelAccount,
  memory: MemoryProvider,
  chat: LiveSource
): Map<string, LiveSource> {
  return new Map<string, LiveSource>([
    [
      "account",
      {
        topics: [ACCOUNT, MEMORY],
        load: async () => ({
          ...account.state(),
          ...NOT_YET,
          memory: {
            name: memory.name,
            location: memory.location,
            entries: await memory.inspect(),
          },
        }),
      },
    ],
    ["chat", chat],
    ["apps", { topics: [], load: async () => [] }],
    ["build", { topics: [], load: async () => ({ id: "" }) }],
    ["computer", { topics: [], load: async () => NOT_YET.computer }],
    ["version", { topics: [], load: async () => ({ version: VERSION }) }],
  ]);
}

/**
 * Opens one person's Imp on their object's storage. `onWake` hears when the harness has work to resume, so the object
 * keeps an alarm armed for it.
 */
export async function openImp(
  storage: DurableObjectStorage,
  onWake: (wake: Wake) => void
) {
  const topics = new Topics();

  const models = createModels({
    credentials: credentialStore(objectSql(storage)),
  });

  // No ChatGPT models: the cloud connects to a model with the person's own API key.
  const account = modelAccount(models, topics);

  await account.ready;

  const registry = createRegistry();

  registry.install(
    defineExtension({
      name: "imp",
      sections: [section("preamble", () => PREAMBLE, { tag: false })],
    })
  );

  // What the imp remembers, in the object's storage, which the agent and Settings both change.
  const memory = knowledgeGraph({
    graph: objectGraph(storage),
    location: "Your Imp, in Imp's cloud",
    changed: () => {
      topics.changed(MEMORY);
    },
  });

  registry.install(memory.extension);

  const harness = await Harness.open(
    await openDurableObjectSqliteStorage(storage),
    { models, registry, onWake },
    context
  );

  const agent = () => ({ model: account.model() ?? NO_MODEL, cwd: "/" });

  const chats = await openChats({
    harness,
    topics,
    apps: () => [],
    context,
    store: objectIndex(storage),
    agent,
  });

  // A key added or removed moves the conversations to its model from their next start.
  let current = JSON.stringify(agent().model);

  topics.on(ACCOUNT, () => {
    const next = JSON.stringify(agent().model);

    if (next !== current) {
      current = next;
      chats.configure().catch((cause: unknown) => {
        console.error("model:", cause);
      });
    }
  });

  const calls = new Map<string, Call>([
    ...accountCalls(account),
    ...memoryCalls(memory),
    ...chatCalls(chats, {
      usable: async () => await account.usable(),
      apps: () => [],
    }),
  ]);

  return {
    harness,
    topics,
    sources: sources(account, memory, chatSource(chats)),
    calls,
    image: async (conversation: string, entry: number, nth: number) =>
      await chats.image(conversation, entry, nth),
  };
}

export type OpenImp = Awaited<ReturnType<typeof openImp>>;
