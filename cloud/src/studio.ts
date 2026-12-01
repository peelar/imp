// Where apps are made in Imp's cloud: the host's studio (host/src/studio) on what the person's Imp object keeps. The
// studio reads the app the imp wrote from its computer's workspace, tries it in a facet on a copy of the data, builds its
// screen with the Worker's esbuild (esbuild.ts), and shows it as the app's draft, which only the person saves, discards
// or undoes, as on a self-hosted host. What a host keeps under DATA_DIR/code the object keeps in its key-value storage:
//
//   studio:<id>          the app's live version and draft, each its files and its server code without types, and
//                        whether it is an app of Imp's installed as it ships or one the person uninstalled
//   history:<id>:<ms>    a version a save replaced, which Undo restores, with its data in the facet `<id>~h<ms>`
//
// Imp's cloud runs only the apps Imp ships that read nothing outside (OFFERED): an app's `app.fetch` waits for the cloud
// to send app requests (docs/cloud.md).
import type { Context } from "@earendil-works/chord/context";
import type { Registry } from "@earendil-works/pi-durable";
import {
  type AppFiles,
  type AppInfo,
  appInfoWith,
  versionsOn,
} from "../../host/src/apps/apps.ts";
import {
  type Call,
  type Calls,
  refused,
  text,
  type Topics,
} from "../../host/src/live/live.ts";
import {
  type CodeStore,
  HISTORY_MS,
  type SavedOver,
  studio,
  studioCalls,
  type VersionHistory,
  withImpServer,
} from "../../host/src/studio/studio.ts";
import { arr, compile, int, obj, opt, str } from "@earendil-works/pi-schema";
import { facetApps, facetData } from "./apps.ts";
import { build, stripTypes } from "./esbuild.ts";
import GUIDE from "./guide.json" with { type: "json" };
import SHIPPED from "./shipped.json" with { type: "json" };

/** The apps Imp ships that the cloud runs so far. GitHub reads api.github.com, which waits for app requests. */
const OFFERED = new Set(["todos"]);

/** What a new Imp has installed. */
const FIRST = ["todos"];

/** Where an Imp from before the studio kept its installed apps' ids, and where it notes that it moved them. */
const OLD_INSTALLED = "apps";
const MOVED = "studio";

/** A shipped app, with its screen as cloud/scripts/shipped.ts built it. */
type ShippedApp = AppInfo & {
  readonly screen: { readonly hash: string; readonly code: string };
};

const shipped: readonly ShippedApp[] = SHIPPED;

const filesSchema = obj({
  "app.json": str(),
  "app.tsx": str(),
  "server.ts": str(),
  "app.css": opt(str()),
});

/** A version the object keeps: its files, and its server code without types (\"\" when it wasn't known). */
const versionSchema = obj({ files: filesSchema, code: str() });

const storedApp = compile(
  obj({
    live: opt(versionSchema),
    draft: opt(versionSchema),
    installed: opt(int()),
    uninstalled: opt(int()),
  })
);

const historyEntry = compile(
  obj({ schema: int(), version: opt(versionSchema) })
);

const idList = compile(arr(str()));

type StoredApp = {
  live?: { readonly files: AppFiles; readonly code: string };
  draft?: { readonly files: AppFiles; readonly code: string };
  installed?: number;
  uninstalled?: number;
};

const appKey = (id: string) => `studio:${id}`;

/** A history entry's key: its time padded, so the entries list in order. */
const historyKey = (id: string, at: number) =>
  `history:${id}:${String(at).padStart(15, "0")}`;

/** The facet a saved-over version's data is kept in. */
const historyFacet = (id: string, at: number) => `${id}~h${at}`;

/**
 * server.ts without its types, by its source: esbuild strips a new one, and the object keeps what it stripped with each
 * version, so an Imp that starts again strips nothing.
 */
function typeStripper() {
  const stripped = new Map<string, string>();

  return {
    strip: async (source: string) => {
      const known = stripped.get(source);

      if (known !== undefined) {
        return known;
      }

      const code = await stripTypes(source);

      stripped.set(source, code);

      return code;
    },
    /** The version as the object keeps it. */
    kept: (files: AppFiles) => ({
      files,
      code: stripped.get(files["server.ts"]) ?? "",
    }),
    remember: ({ files, code }: { files: AppFiles; code: string }) => {
      if (code !== "") {
        stripped.set(files["server.ts"], code);
      }
    },
  };
}

type Stripper = ReturnType<typeof typeStripper>;

type Keeping = {
  readonly kv: SyncKvStorage;
  readonly stripper: Stripper;
  /** Removes a saved-over version's copy of the data. */
  readonly removeData: (copy: string) => void;
};

/** The app's history entries, oldest first, by the time each save happened. */
const historyOf = (kv: SyncKvStorage, id: string) =>
  [...kv.list({ prefix: `history:${id}:` })].map(([key]) =>
    Number(key.slice(key.lastIndexOf(":") + 1))
  );

function objectHistory(
  { kv, stripper, removeData }: Keeping,
  data: {
    readonly snapshot: (id: string, copy: string) => void;
    readonly schemaVersion: (id: string) => number;
  }
): VersionHistory {
  const forget = ({ id, at }: { readonly id: string; readonly at: number }) => {
    kv.delete(historyKey(id, at));
    removeData(historyFacet(id, at));
  };

  return {
    latest(id): SavedOver | undefined {
      const at = historyOf(kv, id).at(-1);

      if (at === undefined) {
        return undefined;
      }

      const entry: unknown = kv.get(historyKey(id, at));

      if (!historyEntry.check(entry)) {
        throw new Error(
          `The version of ${id} before its last save can't be read.`
        );
      }

      if (entry.version) {
        stripper.remember(entry.version);
      }

      return {
        id,
        at,
        schema: entry.schema,
        files: entry.version?.files,
        data: historyFacet(id, at),
      };
    },
    keep(id, live) {
      const at = Date.now();
      const copy = historyFacet(id, at);

      if (live) {
        data.snapshot(id, copy);
      }

      kv.put(historyKey(id, at), {
        schema: data.schemaVersion(id),
        ...(live && { version: stripper.kept(live) }),
      });

      return { id, at, data: copy };
    },
    forget,
    prune(id) {
      for (const at of historyOf(kv, id).slice(0, -1)) {
        if (Date.now() - at > HISTORY_MS) {
          forget({ id, at });
        }
      }
    },
  };
}

function objectCode(keeping: Keeping): CodeStore {
  const { kv, stripper, removeData } = keeping;

  const read = (id: string): StoredApp => {
    const kept: unknown = kv.get(appKey(id));

    return storedApp.check(kept) ? kept : {};
  };

  const dropHistory = (id: string) => {
    for (const at of historyOf(kv, id)) {
      kv.delete(historyKey(id, at));
      removeData(historyFacet(id, at));
    }
  };

  /** Says one thing about the app, in place of anything kept for it. */
  const mark = (id: string, said: StoredApp) => {
    dropHistory(id);
    kv.put(appKey(id), said);
  };

  return {
    any: () => [...kv.list({ prefix: "studio:", limit: 1 })].length > 0,
    put(id, kept, files) {
      kv.put(appKey(id), { ...read(id), [kept]: stripper.kept(files) });
    },
    drop(id, kept) {
      const { [kept]: _dropped, ...rest } = read(id);

      kv.put(appKey(id), rest);
    },
    remove(id) {
      dropHistory(id);
      kv.delete(appKey(id));
    },
    installShipped: (id) => {
      mark(id, { installed: 1 });
    },
    uninstall: (id) => {
      mark(id, { uninstalled: 1 });
    },
  };
}

/** Moves an Imp from before the studio: the apps it had installed become the apps the studio keeps. */
function moveInstalled(kv: SyncKvStorage, code: CodeStore, stripper: Stripper) {
  if (kv.get(MOVED) !== undefined) {
    return;
  }

  const listed: unknown = kv.get(OLD_INSTALLED);

  for (const id of idList.check(listed) ? listed : FIRST) {
    const app = shipped.find((one) => one.id === id && OFFERED.has(one.id));

    if (app?.impServer) {
      code.installShipped(id);
    } else if (app) {
      stripper.remember(app);
      code.put(id, "live", app.files);
    }
  }

  kv.put(MOVED, 1);
  kv.delete(OLD_INSTALLED);
}

type KeptOptions = {
  readonly kv: SyncKvStorage;
  readonly readApp: (files: AppFiles, id: string) => Promise<AppInfo>;
  readonly imp: ReadonlyMap<string, AppFiles>;
};

/** The apps the object keeps: each installed one in its live version, and the drafts. One that can't be read is left out. */
async function keptApps({ kv, readApp, imp }: KeptOptions) {
  /** The version kept as `files`, read; none when there is none or it can't be read (the log says why). */
  const version = async (
    id: string,
    files: AppFiles | undefined
  ): Promise<readonly AppInfo[]> => {
    if (!files) {
      return [];
    }

    try {
      return [await readApp(withImpServer(files, imp.get(id)), id)];
    } catch (error) {
      console.error(`studio: skipped ${id}: ${String(error)}`);

      return [];
    }
  };

  const apps = await Promise.all(
    [...kv.list({ prefix: "studio:" })].map(async ([key, kept]) => {
      const id = key.slice("studio:".length);

      if (!storedApp.check(kept)) {
        return { live: [], drafts: [] };
      }

      const shippedLive = kept.installed
        ? shipped.filter((app) => app.id === id && app.impServer)
        : [];

      const [saved, draft] = await Promise.all([
        version(id, kept.live?.files),
        version(id, kept.draft?.files),
      ]);

      return {
        live: saved.length > 0 ? saved : shippedLive,
        drafts: draft,
      };
    })
  );

  return {
    live: apps.flatMap((app) => app.live),
    drafts: apps.flatMap((app) => app.drafts),
  };
}

export type CloudAppsOptions = {
  readonly ctx: DurableObjectState;
  readonly loader: WorkerLoader;
  readonly topics: Topics;
};

export type StudioParts = {
  /** Where the imp's studio tools go: its registry where it has a computer, else one no conversation uses. */
  readonly registry: Registry;
  readonly files: Parameters<typeof studio>[0]["files"];
  readonly workspace: () => string;
  readonly context: Context;
  /** The hosts the owner's key goes on; undefined when they have no key of that name (secrets.ts). */
  readonly keyHosts: (secret: string) => readonly string[] | undefined;
  readonly previewed: (id: string) => Promise<void>;
  readonly clientFile: Parameters<typeof studio>[0]["clientFile"];
  readonly readShown: Parameters<typeof studio>[0]["readShown"];
};

/**
 * The person's apps on their Imp object, as their actions reach them (`runtime`), and the studio they're made in, which
 * opens once the imp's registry, its computer and its chats are there.
 */
export async function cloudApps({ ctx, loader, topics }: CloudAppsOptions) {
  const { kv } = ctx.storage;
  const stripper = typeStripper();

  for (const app of shipped) {
    stripper.remember(app);
  }

  const readApp = async (files: AppFiles, id: string) =>
    await appInfoWith(stripper.strip, files, id);

  const imp = new Map(
    shipped.flatMap((app) =>
      app.impServer ? [[app.id, app.files] as const] : []
    )
  );

  const data = facetData(ctx);
  const keeping: Keeping = { kv, stripper, removeData: data.remove };
  const store = objectCode(keeping);

  moveInstalled(kv, store, stripper);

  const kept = await keptApps({ kv, readApp, imp });
  const runtime = facetApps({ ctx, loader, topics, live: kept.live });

  /** Opens the studio. */
  const open = (parts: StudioParts) => {
    const versions = versionsOn(runtime, { data, keyHosts: parts.keyHosts });

    const made = studio({
      code: {
        store,
        history: objectHistory(keeping, versions),
        shipped: new Map(
          shipped.flatMap((app) =>
            OFFERED.has(app.id) ? [[app.id, app.files] as const] : []
          )
        ),
        imp,
        guide: GUIDE,
      },
      gateway: versions,
      readApp,
      build,
      screens: shipped.map((app) => app.screen),
      topics,
      ...parts,
      drafts: kept.drafts,
      // Imp's cloud keeps no backup of the apps' code yet.
      liveChanged: () => {
        // Nothing to record.
      },
    });

    const calls: Calls = studioCalls(made).map(([name, call]) =>
      name === "appsInstall"
        ? ([name, refuseUnoffered(call)] as const)
        : ([name, call] as const)
    );

    return { studio: made, versions, calls };
  };

  return { runtime, open };
}

/** Install, refusing an app Imp ships that the cloud doesn't run yet. */
const refuseUnoffered =
  (install: Call): Call =>
  async (args) => {
    const id = text(args, 0);

    return shipped.some((app) => app.id === id) && !OFFERED.has(id)
      ? refused(`Imp's cloud doesn't run the ${id} app yet.`)
      : await install(args);
  };
