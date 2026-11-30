// The parts of one person's Imp that run in the cloud today, put together on their Durable Object's storage: the
// model account (a ChatGPT sign-in or an API key), the Pi Durable harness and the conversations, memory, the apps (apps.ts), and what
// the shell reads and changes of them. The host's own contexts do the work; this file hands them the object's storage instead of a data directory.
// What the cloud does not run yet (building apps, the computer, secrets) the shell reads as empty, and as the cloud's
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
  CHATGPT_MODELS,
  chatgptProvider,
  credentialStore,
  modelAccount,
  type ModelAccount,
  TOPIC as ACCOUNT,
} from "../../host/src/account/account.ts";
import { actionsExtension } from "../../host/src/actions/actions.ts";
import { appCall, appSource, appsOn } from "../../host/src/apps/apps.ts";
import {
  chatCalls,
  chatSource,
  openChats,
} from "../../host/src/chats/chats.ts";
import type { Json } from "../../sdk/app.ts";
import {
  type Answer,
  type Call,
  type LiveSource,
  Topics,
} from "../../host/src/live/live.ts";
import {
  macCalls,
  openMac,
  type Mac,
  TOPIC as MAC,
} from "../../host/src/mac/mac.ts";
import {
  knowledgeGraph,
  memoryCalls,
  type MemoryProvider,
  TOPIC as MEMORY,
} from "../../host/src/memory/memory.ts";
import { facetApps } from "./apps.ts";
import { objectGraph } from "./graph.ts";
import {
  objectChoice,
  objectHostId,
  objectIndex,
  objectSql,
} from "./storage.ts";

const context = BACKGROUND_CONTEXT;

/** The release the shell shows in Settings. */
const VERSION = "cloud";

const PREAMBLE =
  "You are Imp, the user's own imp: a small, clever, loyal helper that runs their errands in the Imp app. In Imp's cloud you have no computer of your own yet, so you can't build apps; you answer in words, and use the user's apps through their actions. The user is not an engineer: never use words like VM, container, sandbox, SSH, token or tailnet, and never ask them to run a command or edit a file by hand. Keep answers short.";

/** The model a conversation is made with before the person connects one; their account's model replaces it. */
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
function sources({
  account,
  mac,
  memory,
  chat,
  apps,
}: {
  readonly account: ModelAccount;
  readonly mac: Mac;
  readonly memory: MemoryProvider;
  readonly chat: LiveSource;
  readonly apps: LiveSource;
}): Map<string, LiveSource> {
  return new Map<string, LiveSource>([
    [
      "account",
      {
        topics: [ACCOUNT, MAC, MEMORY],
        load: async () => ({
          ...account.state(),
          ...NOT_YET,
          mac: mac.state(),
          memory: {
            name: memory.name,
            location: memory.location,
            entries: await memory.inspect(),
          },
        }),
      },
    ],
    ["chat", chat],
    ["apps", apps],
    ["build", { topics: [], load: async () => ({ id: "" }) }],
    ["computer", { topics: [], load: async () => NOT_YET.computer }],
    ["version", { topics: [], load: async () => ({ version: VERSION }) }],
  ]);
}

export type ImpOptions = {
  readonly ctx: DurableObjectState;
  /** Loads the apps' code as Dynamic Workers. */
  readonly loader: WorkerLoader;
  /** Hears when the harness has work to resume, so the object keeps an alarm armed for it. */
  readonly onWake: (wake: Wake) => void;
};

/** The imp's registry: who it is, what it remembers, the person's Mac, and its apps' actions. */
function impRegistry(
  memory: MemoryProvider,
  mac: Mac,
  apps: ReturnType<typeof appsOn>
) {
  const registry = createRegistry();

  registry.install(
    defineExtension({
      name: "imp",
      sections: [section("preamble", () => PREAMBLE, { tag: false })],
    })
  );
  registry.install(memory.extension);
  registry.install(mac.extension);
  // The apps' operations, behind the catalogue's search and run; the cloud connects no MCP servers yet.
  registry.install(
    actionsExtension({
      apps: apps.agent,
      servers: {
        list: () => [],
        tools: async () => [],
        call: async () => ({ text: "", error: true }),
      },
    })
  );

  return registry;
}

/** Opens one person's Imp on their object's storage. */
export async function openImp({ ctx, loader, onWake }: ImpOptions) {
  const { storage } = ctx;
  const topics = new Topics();

  const models = createModels({
    credentials: credentialStore(objectSql(storage)),
  });

  // Sign in with ChatGPT, as on a self-hosted host: its token reaches the model at api.openai.com, which takes a
  // Worker's requests where chatgpt.com's Codex backend refuses them. The browser's callback never reaches the object, so
  // the person pastes its address. The object keeps the tokens in its own SQLite. Or the person's own API key.
  models.setProvider(chatgptProvider());

  const account = modelAccount(models, topics, {
    ids: CHATGPT_MODELS,
    choice: objectChoice(storage),
    hostId: objectHostId(storage),
  });

  await account.ready;

  // What the imp remembers, in the object's storage, which the agent and Settings both change.
  const memory = knowledgeGraph({
    graph: objectGraph(storage),
    location: "Your Imp, in Imp's cloud",
    changed: () => {
      topics.changed(MEMORY);
    },
  });

  // The person's Mac: the folders they shared from the Mac app, which the imp works in through it.
  const mac = openMac(topics);

  const installed = facetApps({ ctx, loader, topics });
  const apps = appsOn(installed.runtime);

  const harness = await Harness.open(
    await openDurableObjectSqliteStorage(storage),
    { models, registry: impRegistry(memory, mac, apps), onWake },
    context
  );

  const agent = () => ({ model: account.model() ?? NO_MODEL, cwd: "/" });

  const chats = await openChats({
    harness,
    topics,
    apps: installed.labels,
    context,
    store: objectIndex(storage),
    agent,
  });

  followModel(topics, agent, chats);

  const calls = new Map<string, Call>([
    ...accountCalls(account),
    ...memoryCalls(memory),
    ...macCalls(mac),
    ...installed.calls,
    ...chatCalls(chats, {
      usable: async () => await account.usable(),
      apps: installed.labels,
    }),
  ]);

  const shell = sources({
    account,
    mac,
    memory,
    chat: chatSource(chats),
    apps: installed.source,
  });

  return {
    harness,
    topics,
    /** What the shell reads under `source`, the shell's own or an app's, with its arguments in order. */
    live: (source: string, args: readonly Json[]) =>
      shell.get(source) ?? appSource(apps, source, args),
    /** The change the shell names, the shell's own or an app's. */
    call: (name: string) => calls.get(name) ?? appCall(apps, name),
    image: async (conversation: string, entry: number, nth: number) =>
      await chats.image(conversation, entry, nth),
  };
}

/** A key added or removed moves the conversations to its model from their next start. */
function followModel(
  topics: Topics,
  agent: () => {
    readonly model: { readonly provider: string; readonly modelId: string };
  },
  chats: { readonly configure: () => Promise<void> }
) {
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
}

export type OpenImp = Awaited<ReturnType<typeof openImp>>;
