// The person's apps in Imp's cloud, each version in a facet of their Imp object (runner.ts) with its data in the
// facet's own SQLite: the live version in the facet named by the app's id, a draft beside it in `<id>~draft`, and a
// version being tried in `<id>~check`, as a self-hosted host runs them in slots on the agent's machine. This file is the
// runtime the host's app checks and the studio's versions run on (`appsOn` and `versionsOn` in host/src/apps/apps.ts):
// it loads each slot's facet, checks what the facet reports as a self-hosted host checks what the agent's machine
// reports, migrates its data, and runs its operations. A slot's data is copied, kept for Undo and put back with the
// facets' own `clone`, while nothing runs in the slot it fills. Which versions there are is the studio's (studio.ts).
import { createHash } from "node:crypto";
import type { Json } from "../../sdk/app.ts";
import {
  type AppInfo,
  appTopic,
  checkManifest,
  json,
  OPERATIONS_TOPIC,
  reportedManifestCheck,
  type SlotData,
  type VersionsRuntime,
} from "../../host/src/apps/apps.ts";
import type { Topics } from "../../host/src/live/live.ts";
import {
  bool,
  compile,
  int,
  lit,
  obj,
  str,
  union,
} from "@earendil-works/pi-schema";
import { COMPATIBILITY_DATE } from "../compatibility.ts";
import { RUNNER } from "./runner.ts";

/** A facet's answer to a call: the app's value as JSON, as a self-hosted host takes it from the agent's machine. */
const callAnswer = compile(
  union([
    obj({ ok: lit(true), value: json, wrote: bool() }),
    obj({ ok: lit(false), error: str(), wrote: bool() }),
  ])
);

const migrations = compile(int());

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

/** The slot's facet of the Imp object, loading the app's code and the runner as a Dynamic Worker. */
const facetOf =
  (ctx: DurableObjectState, loader: WorkerLoader) =>
  (slot: string, app: AppInfo) =>
    ctx.facets.get<Facet>(slot, () => ({
      class: loader
        .get(`${app.id}:${app.hash}:${RUNNER_HASH}`, () => ({
          compatibilityDate: COMPATIBILITY_DATE,
          mainModule: "runner.js",
          modules: { "runner.js": RUNNER, "app.js": app.code },
          globalOutbound: null,
        }))
        .getDurableObjectClass<Facet>("App"),
    }));

/** Where the Imp notes how many migrations a slot's data has had, beside the facet's own count. */
const schemaKey = (slot: string) => `schema:${slot}`;

/**
 * The slots' data, in their facets. The Imp notes each slot's migrations itself, as it can't read a facet's storage
 * without starting it, and moves the note with the data.
 */
export function facetData(ctx: DurableObjectState): SlotData {
  const { kv } = ctx.storage;

  const noteOf = (slot: string) => {
    const count: unknown = kv.get(schemaKey(slot));

    return migrations.check(count) ? count : undefined;
  };

  const copy = (from: string, to: string) => {
    ctx.facets.clone(from, to);

    const count = noteOf(from);

    if (count === undefined) {
      kv.delete(schemaKey(to));
    } else {
      kv.put(schemaKey(to), count);
    }
  };

  return {
    copy,
    snapshot: copy,
    restore: (slot, kept) => {
      copy(kept, slot);
    },
    remove: (slot) => {
      ctx.facets.delete(slot);
      kv.delete(schemaKey(slot));
    },
    schemaVersion: (slot) => noteOf(slot) ?? 0,
  };
}

export type FacetAppsOptions = {
  readonly ctx: DurableObjectState;
  readonly loader: WorkerLoader;
  readonly topics: Topics;
  /** The live versions to start with, each in the slot named by its id. */
  readonly live: readonly AppInfo[];
};

/** The apps' versions, each in a facet of the Imp object. */
export function facetApps({ ctx, loader, topics, live }: FacetAppsOptions) {
  const facet = facetOf(ctx, loader);
  const slots = new Map<string, AppInfo>(live.map((app) => [app.id, app]));
  const loads = new Map<string, ReturnType<typeof load>>();
  const known = new Map<string, Awaited<ReturnType<typeof load>>>();

  const appIn = (slot: string) => {
    const app = slots.get(slot);

    if (!app) {
      throw new Error(`There is no ${slot} app.`);
    }

    return app;
  };

  async function load(slot: string, app: AppInfo) {
    const reported = await facet(slot, app).manifest();

    if (!reportedManifestCheck.check(reported)) {
      throw new Error(`The ${app.id} app reported a manifest Imp can't read.`);
    }

    const version = checkManifest(app.id, reported);

    await facet(slot, app).migrate(app.id, version.manifest.schema);
    ctx.storage.kv.put(schemaKey(slot), version.manifest.schema.length);
    known.set(slot, version);
    topics.changed(OPERATIONS_TOPIC);

    return version;
  }

  const loaded = async (slot: string) => {
    let loading = loads.get(slot);

    if (!loading) {
      loading = load(slot, appIn(slot));
      loads.set(slot, loading);
      loading.catch(() => loads.delete(slot));
    }

    return await loading;
  };

  /** Stops the slot's facet and lets go of what it loaded. Its data stays. */
  const stop = (slot: string, why: string) => {
    ctx.facets.abort(slot, new Error(why));
    loads.delete(slot);
    known.delete(slot);
  };

  const runtime: VersionsRuntime = {
    slots: () => slots,
    loaded,
    known: (slot) => known.get(slot),
    async call({ slot, name, args, caller }) {
      await loaded(slot);

      const app = appIn(slot);

      const answer = await facet(slot, app).call({
        id: app.id,
        name,
        args,
        caller,
      });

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
    /** Starts `app` in `slot`, replacing what ran there, and answers it once it loaded and its data migrated. */
    async install(slot, app) {
      stop(slot, `Another version of ${app.id} runs in its place.`);
      slots.set(slot, app);
      topics.changed(appTopic(app.id));

      return await loaded(slot);
    },
    /** Stops whatever runs in `slot`, and answers what it was. Its data stays. */
    uninstall(slot) {
      const app = slots.get(slot);

      stop(slot, `The ${app?.id ?? slot} app stopped.`);
      slots.delete(slot);

      if (app) {
        topics.changed(appTopic(app.id));
        topics.changed(OPERATIONS_TOPIC);
      }

      return app;
    },
  };

  return runtime;
}
