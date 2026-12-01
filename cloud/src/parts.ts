// The parts of one person's Imp that run in the cloud today, put together on their Durable Object's storage: the
// model account (a ChatGPT sign-in or an API key), the Pi Durable harness and the conversations, memory, the apps and
// the studio they're built in (studio.ts), the imp's computer (computer.ts), secrets (secrets.ts), and what the shell
// reads and changes of them. The host's own contexts do the work; this file hands them the object's storage instead of
// a data directory. What the cloud does not run yet (tricks, routines, backup) the shell reads as empty, and as the
// cloud's edition it leaves out what would offer them (client/src/app/types.ts, `edition`; docs/cloud.md).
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
import { CodingTools } from "@earendil-works/pi-durable/tools";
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
import { appsSource } from "../../host/src/studio/studio.ts";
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
import {
  secretsCalls,
  TOPIC as SECRETS,
} from "../../host/src/secrets/secrets.ts";
import {
  type CloudComputer,
  type ComputerSettings,
  openComputer,
  TOPIC as COMPUTER,
  WORKSPACE,
} from "./computer.ts";
import { objectGraph } from "./graph.ts";
import { type CloudSecrets, cloudSecrets } from "./secrets.ts";
import { cloudApps } from "./studio.ts";
import {
  objectChoice,
  objectHostId,
  objectIndex,
  objectSql,
} from "./storage.ts";

const context = BACKGROUND_CONTEXT;

/** The release the shell shows in Settings. */
const VERSION = "cloud";

/** Who the imp is, said first in its prompt: with its computer, or without one where the cloud has none. */
const preamble = (computer: boolean) =>
  computer
    ? `You are Imp, the user's own imp: a small, clever, loyal helper that runs their errands in the Imp app. You have your own Linux computer: the read, write, edit, and bash tools run on it, in ${WORKSPACE}. You answer in words, use the user's apps through their actions, build and change apps for them, and do the rest on your computer. In Imp's cloud an app can't read other services yet (app.fetch fails and sync never runs), so build apps that keep their own data, and say so if the user asks for one that reads a service. Act without asking, except before destructive or irreversible actions. When a tool says your computer is resting for the day or switched off, tell the user what it says, in plain words. The user is not an engineer: never use words like VM, container, sandbox, SSH, token or tailnet, and never ask them to run a command or edit a file by hand. Keep answers short.`
    : "You are Imp, the user's own imp: a small, clever, loyal helper that runs their errands in the Imp app. In Imp's cloud you have no computer of your own, so you can't build apps; you answer in words, and use the user's apps through their actions. The user is not an engineer: never use words like VM, container, sandbox, SSH, token or tailnet, and never ask them to run a command or edit a file by hand. Keep answers short.";

/** The model a conversation is made with before the person connects one; their account's model replaces it. */
const NO_MODEL = { provider: API, modelId: "" };

/** What Settings shows of the parts the cloud does not run yet, in the shapes client/src/app/types.ts names. */
const NOT_YET = {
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
  drafts: [],
  introduceApps: false,
  version: VERSION,
  edition: "cloud",
} satisfies Record<string, Answer>;

/** The shell's live sources, by the names client/app.ts opens. */
function sources({
  account,
  signedInAs,
  secrets,
  mac,
  memory,
  computer,
  chat,
  apps,
}: {
  readonly account: ModelAccount;
  /** The email the person signed in to Imp's cloud with, which Settings shows beside Log out. */
  readonly signedInAs: () => string;
  readonly secrets: CloudSecrets;
  readonly mac: Mac;
  readonly memory: MemoryProvider;
  readonly computer: CloudComputer;
  readonly chat: LiveSource;
  readonly apps: LiveSource;
}): Map<string, LiveSource> {
  return new Map<string, LiveSource>([
    [
      "account",
      {
        topics: [ACCOUNT, MAC, MEMORY, COMPUTER, SECRETS],
        load: async () => ({
          ...account.state(),
          ...NOT_YET,
          signedInAs: signedInAs(),
          secrets: secrets.state(),
          mac: mac.state(),
          computer: computer.state(),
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
    ["computer", { topics: [COMPUTER], load: async () => computer.state() }],
    ["version", { topics: [], load: async () => ({ version: VERSION }) }],
  ]);
}

export type ImpOptions = {
  readonly ctx: DurableObjectState;
  /** Loads the apps' code as Dynamic Workers. */
  readonly loader: WorkerLoader;
  /** Hears when the harness has work to resume, so the object keeps an alarm armed for it. */
  readonly onWake: (wake: Wake) => void;
  /** Whose Imp this is: their account, and their email once the Worker has said it. */
  readonly account: string;
  readonly email: () => string;
  /** SECRETS_KEY, the Worker's secret that seals every person's secrets (secrets.ts). */
  readonly secretsKey: string;
  /** What the Worker's environment says of the computers. */
  readonly computer: ComputerSettings;
  /** Hears when the computer's next pause moved (`computer.wake()`), so the object keeps an alarm armed for it. */
  readonly onComputer: () => void;
};

/** The imp's registry: its computer's file and shell tools where it has one, who it is, what it remembers, the person's Mac, and its apps' actions. */
function impRegistry({
  memory,
  mac,
  apps,
  computer,
}: {
  readonly memory: MemoryProvider;
  readonly mac: Mac;
  readonly apps: ReturnType<typeof appsOn>;
  /** Whether the imp has a computer. */
  readonly computer: boolean;
}) {
  const registry = createRegistry();

  if (computer) {
    registry.install(CodingTools);
  }

  registry.install(
    defineExtension({
      name: "imp",
      sections: [section("preamble", () => preamble(computer), { tag: false })],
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

/**
 * The imp's tools, and the person's keys and logins, sealed in their object, which the imp asks for when it lacks one
 * (secrets.ts) and so installs its tools in the same registry.
 */
function impTools({
  storage,
  topics,
  computer,
  secretsKey,
  ...parts
}: Omit<Parameters<typeof impRegistry>[0], "computer"> & {
  readonly storage: DurableObjectStorage;
  readonly topics: Topics;
  readonly computer: CloudComputer;
  readonly secretsKey: string;
}) {
  const registry = impRegistry({ ...parts, computer: computer.available });

  const secrets = cloudSecrets({
    storage,
    secret: secretsKey,
    topics,
    registry,
    machine: computer.machine,
  });

  return { registry, secrets };
}

/**
 * The studio the imp builds apps in. It reads and writes the imp's workspace on its computer, so the imp builds apps only
 * where it has one; elsewhere its tools go to a registry no conversation uses.
 */
function openStudio({
  installed,
  registry,
  computer,
  keyHosts,
  previewed,
  assets,
}: {
  readonly installed: Awaited<ReturnType<typeof cloudApps>>;
  /** The Worker's assets, where a deploy put the client's build. */
  readonly assets: Fetcher;
  readonly registry: ReturnType<typeof createRegistry>;
  readonly computer: CloudComputer;
  readonly keyHosts: (secret: string) => readonly string[] | undefined;
  readonly previewed: (id: string) => Promise<void>;
}) {
  const built = installed.open({
    registry: computer.available ? registry : createRegistry(),
    files: () => computer.env(),
    workspace: () => WORKSPACE,
    context,
    keyHosts,
    previewed,
    clientFile: async (file) => {
      // The binding answers frame.html at /frame, as the Worker serves it (worker.ts).
      const response = await assets.fetch(
        `https://assets.local${file.replace(/\.html$/, "")}`
      );

      return response.ok
        ? new Uint8Array(await response.arrayBuffer())
        : undefined;
    },
    readShown: async (app, name, args) =>
      await appsOn(installed.runtime).fromShell({
        app,
        kind: "read",
        name,
        args,
      }),
  });

  built.studio.start().catch((cause: unknown) => {
    console.error("studio:", cause);
  });

  return built;
}

/** The model account, a ChatGPT sign-in or the person's own API key, kept in the object's own SQLite. */
async function openAccount(storage: DurableObjectStorage, topics: Topics) {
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

  return { models, account };
}

/** Opens one person's Imp on their object's storage. */
export async function openImp({ ctx, loader, onWake, ...whose }: ImpOptions) {
  const { storage } = ctx;
  const topics = new Topics();

  const { models, account } = await openAccount(storage, topics);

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

  const installed = await cloudApps({ ctx, loader, topics });
  const apps = appsOn(installed.runtime);

  const computer = openComputer({
    storage,
    topics,
    settings: whose.computer,
    account: whose.account,
    email: whose.email,
    changed: whose.onComputer,
  });

  const { registry, secrets } = impTools({
    storage,
    topics,
    memory,
    mac,
    apps,
    computer,
    secretsKey: whose.secretsKey,
  });

  const harness = await Harness.open(
    await openDurableObjectSqliteStorage(storage),
    {
      models,
      registry,
      onWake,
      // Built for each tool call; where the cloud has no computers, the imp has no tools that need one.
      ...(computer.available && {
        env: async ({ cwd }: { readonly cwd?: string | undefined }) =>
          computer.env(cwd),
      }),
    },
    context
  );

  const agent = () => ({
    model: account.model() ?? NO_MODEL,
    cwd: computer.available ? WORKSPACE : "/",
  });

  const built = openStudio({
    installed,
    registry,
    computer,
    assets: whose.computer.assets,
    keyHosts: secrets.keyHosts,
    // A preview only comes from a chat's tool call, once the chats are open.
    previewed: async (id) => {
      await chats.previewed(id);
    },
  });

  const chats = await openChats({
    harness,
    topics,
    apps: built.versions.apps,
    context,
    store: objectIndex(storage),
    agent,
  });

  followModel(topics, agent, chats);

  const calls = new Map<string, Call>([
    ...accountCalls(account),
    ...memoryCalls(memory),
    ...macCalls(mac),
    ...secretsCalls(secrets),
    ...built.calls,
    ...chatCalls(chats, {
      usable: async () => await account.usable(),
      apps: built.versions.apps,
    }),
  ]);

  const shell = sources({
    account,
    signedInAs: whose.email,
    secrets,
    mac,
    memory,
    computer,
    chat: chatSource(chats),
    apps: appsSource(built.studio),
  });

  return {
    harness,
    topics,
    computer,
    /** What the shell reads under `source`, the shell's own or an app's, with its arguments in order. */
    live: (source: string, args: readonly Json[]) =>
      shell.get(source) ?? appSource(apps, source, args),
    /** The change the shell names, the shell's own or an app's. */
    call: (name: string) => calls.get(name) ?? appCall(apps, name),
    image: async (conversation: string, entry: number, nth: number) =>
      await chats.image(conversation, entry, nth),
    /** The script of an app's screen (its draft's, else its live one's), for the shell's frame. */
    screen: async (id: string) => await built.studio.screen(id),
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
