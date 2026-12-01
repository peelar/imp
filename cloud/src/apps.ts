// The person's apps in Imp's cloud: the apps Imp ships that they installed, each running in a facet of their Imp object
// (runner.ts) with its data in the facet's own SQLite. This file is the runtime the host's app checks run on (`appsOn`
// in host/src/apps/apps.ts): it loads each app's facet, checks what the facet reports as a self-hosted host checks
// what the agent's machine reports, migrates its data, and runs its operations. Todos is installed in a new Imp, as
// the first app; building apps needs the computer, which the cloud doesn't have yet.
import { createHash } from "node:crypto";
import type { Json } from "../../sdk/app.ts";
import {
  type AppInfo,
  type AppRuntime,
  appTopic,
  checkManifest,
  json,
  OPERATIONS_TOPIC,
  reportedManifestCheck,
} from "../../host/src/apps/apps.ts";
import {
  type Calls,
  type LiveSource,
  ok,
  refused,
  text,
  type Topics,
} from "../../host/src/live/live.ts";
import { bool, compile, lit, obj, str, union } from "@earendil-works/pi-schema";
import { COMPATIBILITY_DATE } from "../compatibility.ts";
import { RUNNER } from "./runner.ts";
import SHIPPED from "./shipped.json" with { type: "json" };

/** The topic of the list of installed apps. */
const LIST = "apps:installed";

/** Where the installed apps' ids are kept, in the Imp's storage. */
const INSTALLED = "apps";

/** What a new Imp has installed. */
const FIRST = ["todos"];

/** The apps Imp ships that the cloud runs so far. GitHub reads with the person's key, which waits for secrets. */
const OFFERED = new Set(["todos"]);

/** A shipped app, with its screen as cloud/scripts/shipped.ts built it. */
type ShippedApp = AppInfo & {
  readonly screen: { readonly hash: string; readonly code: string };
};

const shipped: readonly ShippedApp[] = SHIPPED;

const offered = shipped.filter((app) => OFFERED.has(app.id));

/** A facet's answer to a call: the app's value as JSON, as a self-hosted host takes it from the agent's machine. */
const callAnswer = compile(
  union([
    obj({ ok: lit(true), value: json, wrote: bool() }),
    obj({ ok: lit(false), error: str(), wrote: bool() }),
  ])
);

/**
 * What the runner in a facet offers the Imp (runner.ts). It answers objects, which the Imp checks: the app's module may
 * have put anything in them.
 */
type Facet = Rpc.DurableObjectBranded & {
  readonly manifest: () => object;
  readonly migrate: (id: string, schema: readonly string[]) => void;
  readonly call: (request: {
    readonly id: string;
    readonly name: string;
    readonly args: Json;
    readonly caller: string;
  }) => object;
};

/** A short, stable name for the runner's code, so a changed runner loads as a new Dynamic Worker. */
const RUNNER_HASH = createHash("sha256")
  .update(RUNNER)
  .digest("hex")
  .slice(0, 16);

/** An app's facet of the Imp object, loading the app's code and the runner as a Dynamic Worker. */
const facetOf =
  (ctx: DurableObjectState, loader: WorkerLoader) => (app: AppInfo) =>
    ctx.facets.get<Facet>(app.id, () => ({
      class: loader
        .get(`${app.id}:${app.hash}:${RUNNER_HASH}`, () => ({
          compatibilityDate: COMPATIBILITY_DATE,
          mainModule: "runner.js",
          modules: { "runner.js": RUNNER, "app.js": app.code },
          globalOutbound: null,
        }))
        .getDurableObjectClass<Facet>("App"),
    }));

type RuntimeOptions = {
  readonly facet: ReturnType<typeof facetOf>;
  readonly slots: () => ReadonlyMap<string, AppInfo>;
  readonly topics: Topics;
};

/** The runtime the host's app checks run on, over the installed apps' facets. */
function facetRuntime({ facet, slots, topics }: RuntimeOptions) {
  const loads = new Map<string, ReturnType<typeof load>>();
  const known = new Map<string, Awaited<ReturnType<typeof load>>>();

  const appIn = (slot: string) => {
    const app = slots().get(slot);

    if (!app) {
      throw new Error(`There is no ${slot} app.`);
    }

    return app;
  };

  async function load(app: AppInfo) {
    const reported = await facet(app).manifest();

    if (!reportedManifestCheck.check(reported)) {
      throw new Error(`The ${app.id} app reported a manifest Imp can't read.`);
    }

    const version = checkManifest(app.id, reported);

    await facet(app).migrate(app.id, version.manifest.schema);
    known.set(app.id, version);
    topics.changed(OPERATIONS_TOPIC);

    return version;
  }

  const loaded = async (slot: string) => {
    const app = appIn(slot);
    let loading = loads.get(slot);

    if (!loading) {
      loading = load(app);
      loads.set(slot, loading);
      loading.catch(() => loads.delete(slot));
    }

    return await loading;
  };

  const runtime: AppRuntime = {
    slots,
    loaded,
    known: (slot) => known.get(slot),
    async call({ slot, name, args, caller }) {
      await loaded(slot);

      const app = appIn(slot);
      const answer = await facet(app).call({ id: app.id, name, args, caller });

      if (!callAnswer.check(answer)) {
        throw new Error(
          `The ${app.id} app answered ${name} with what Imp can't read.`
        );
      }

      if (answer.wrote) {
        topics.changed(appTopic(app.id));
      }

      if (!answer.ok) {
        throw new Error(answer.error);
      }

      return answer.value;
    },
  };

  /** Lets go of an app's loaded code, as when it is uninstalled. */
  const forget = (slot: string) => {
    loads.delete(slot);
    known.delete(slot);
  };

  return { runtime, forget };
}

export type FacetAppsOptions = {
  readonly ctx: DurableObjectState;
  readonly loader: WorkerLoader;
  readonly topics: Topics;
};

/** The installed apps, on facets of the Imp object. */
export function facetApps({ ctx, loader, topics }: FacetAppsOptions) {
  const installed = () => {
    const ids = new Set(ctx.storage.kv.get<string[]>(INSTALLED) ?? FIRST);

    return new Map(
      offered.flatMap((app) =>
        ids.has(app.id) ? [[app.id, app] as const] : []
      )
    );
  };

  let slots: ReadonlyMap<string, ShippedApp> = installed();

  const { runtime, forget } = facetRuntime({
    facet: facetOf(ctx, loader),
    slots: () => slots,
    topics,
  });

  const keep = (ids: readonly string[]) => {
    ctx.storage.kv.put(INSTALLED, ids);
    slots = installed();
    topics.changed(LIST);
    topics.changed(OPERATIONS_TOPIC);
  };

  return {
    runtime,
    /** The installed apps, as the chat names them. */
    labels: () => [...slots.values()],
    /** The script of an installed app's screen, which the shell's frame runs (/api/screen/<id>). */
    screen: (id: string) => slots.get(id)?.screen,
    /** The installed apps as the shell lists them (client/src/shell/types.ts, AppTile). */
    source: {
      topics: [LIST],
      load: async () =>
        [...slots.values()].map((app) => ({
          id: app.id,
          name: app.name,
          description: app.description,
          symbol: app.symbol,
          cover: app.cover,
          draft: false,
          screen: app.screen.hash,
          undo: "",
          reads: "",
          sync: "",
          needs: "",
          shipped: true,
        })),
    } satisfies LiveSource,
    calls: [
      [
        "appsInstall",
        (args) => {
          const id = text(args, 0);

          if (!offered.some((app) => app.id === id)) {
            return refused(`Imp's cloud doesn't run the ${id} app yet.`);
          }

          keep([...new Set([...slots.keys(), id])]);

          return ok;
        },
      ],
      [
        "appsUninstall",
        (args) => {
          const id = text(args, 0);

          // Its data stays in its facet, for when it is installed again.
          ctx.facets.abort(id, new Error(`The ${id} app was uninstalled.`));
          forget(id);
          keep([...slots.keys()].filter((slot) => slot !== id));

          return ok;
        },
      ],
    ] satisfies Calls,
  };
}
