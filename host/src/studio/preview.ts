// The agent's side of making an app: a preview. The studio takes the app's folder from the agent's workspace, tries
// its server code on a copy of the data, builds its screen (screens.ts), and only then makes it the app's draft, which
// the shell shows in the app's tab with Save and Discard.
import type { AppFiles, AppInfo, Manifest, Which } from "../apps/apps.ts";
import type { ImpServers } from "./code.ts";
import type { CodeStore, ReadApp, StudioGateway } from "./kept.ts";
import { requireAppLook } from "./look.ts";
import type { ScreenCache } from "./screens.ts";
import { type AgentWorkspace, requireAppId } from "./workspace.ts";

export type PreviewOptions = {
  readonly gateway: StudioGateway;
  readonly workspace: AgentWorkspace;
  readonly folders: CodeStore;
  readonly readApp: ReadApp;
  /** The screens the host built, which a preview's must build into before it shows. */
  readonly screens: ScreenCache;
  /** The apps whose server code is Imp's (code.ts). */
  readonly imp: ImpServers;
  /** Tells the open shells that the apps changed. */
  readonly appsChanged: () => void;
  /** Hears of the new draft before the shells are told to load it. */
  readonly previewed: (id: string) => Promise<void>;
};

/**
 * Throws, for an app whose server code is Imp's, when a version changes it: its server.ts and app.json come with Imp,
 * and only its screen is the person's.
 */
export function requireImpServer(files: AppFiles, imp: AppFiles | undefined) {
  const changed = imp
    ? (["server.ts", "app.json"] as const).filter(
        (name) => files[name] !== imp[name]
      )
    : [];

  if (changed.length > 0) {
    throw new Error(
      `This app's server.ts and app.json come with Imp, and Imp's updates replace them, so only its screen (app.tsx) is the user's to change. Put back ${changed.join(" and ")} as app_code wrote them. If the screen needs data the app does not give, tell the user what is missing.`
    );
  }
}

/**
 * Throws when the screen names an operation server.ts lacks, or uses a read as a write or a write as a read: the
 * screen's `useRead("<name>")` and `useWrite("<name>")` (client/src/kit) each name one of the app's operations.
 */
function requireScreenOperations(
  id: string,
  screen: string,
  manifest: Manifest
) {
  const uses = [
    ...screen.matchAll(/\buse(Read|Write)\s*(?:<[^>]*>)?\(\s*["'`](\w+)["'`]/g),
  ];

  const problems = uses.flatMap(([, hook, name = ""]) => {
    const operation = manifest.operations.find((o) => o.name === name);
    const kind = hook === "Read" ? "read" : "write";

    if (!operation) {
      return [
        `use${hook}("${name}") names no operation in server.ts (${manifest.operations.map((o) => o.name).join(", ") || "it has none"})`,
      ];
    }

    return operation.kind === kind
      ? []
      : [
          `use${hook}("${name}"): ${name} is a ${operation.kind}, so use use${operation.kind === "read" ? "Read" : "Write"}`,
        ];
  });

  if (problems.length > 0) {
    throw new Error(`apps/${id}/app.tsx: ${problems.join("; ")}.`);
  }
}

/** Whether data that had the migrations `had` reaches `schema` by adding migrations: none of its own changed. */
const leadsTo = (had: readonly string[], schema: readonly string[]) =>
  had.length <= schema.length && had.every((sql, i) => schema[i] === sql);

export function appPreview(options: PreviewOptions) {
  const { gateway, workspace, folders, screens } = options;

  /** The manifest of one of the app's versions; none when it has none or it does not load. */
  const manifestOf = async (
    id: string,
    which: Which
  ): Promise<Manifest | undefined> => {
    if (!(which === "draft" ? gateway.draft(id) : gateway.live(id))) {
      return undefined;
    }

    try {
      return await gateway.manifest(id, which);
    } catch {
      return undefined;
    }
  };

  /** Migrations are kept in order and never changed once the user's data has had them. */
  const requireSavedMigrations = async (id: string, manifest: Manifest) => {
    const saved = await manifestOf(id, "live");

    const changed =
      saved?.schema.findIndex((sql, i) => manifest.schema[i] !== sql) ?? -1;

    if (saved && changed >= 0) {
      throw new Error(
        `Migration ${changed + 1} in server.ts differs from the one the user's data already has (${JSON.stringify(saved.schema[changed])}). Keep the saved migrations as they are and add a new one at the end.`
      );
    }
  };

  /**
   * The version's manifest, from its server code on a copy of the data the draft will run on: the draft's own while
   * its migrations still lead to the new ones, so test entries survive a change that keeps the data's structure; else
   * the live data.
   */
  const check = async (app: AppInfo) => {
    const [previous, manifest] = await Promise.all([
      manifestOf(app.id, "draft"),
      gateway.trial(app, "live"),
    ]);

    await requireSavedMigrations(app.id, manifest);

    return previous !== undefined && leadsTo(previous.schema, manifest.schema)
      ? { manifest: await gateway.trial(app, "draft"), keepDraftData: true }
      : { manifest, keepDraftData: false };
  };

  /** Checks the workspace's version of an app and makes it the app's draft, shown in its tab. */
  return async function preview(id: string) {
    requireAppId(id);

    const files = await workspace.read(id);

    requireImpServer(files, options.imp.get(id));

    const app = await options.readApp(files, id);
    const { manifest, keepDraftData } = await check(app);

    // The screen keeps to the design system, builds, and reads only what server.ts offers.
    requireAppLook(id, app.files);
    await screens.get(id, app.files);
    requireScreenOperations(id, app.files["app.tsx"], manifest);

    // All good: this is the draft now.
    folders.put(id, "draft", app.files);
    await gateway.stage(app, { keepData: keepDraftData });
    await options.previewed(id);
    options.appsChanged();

    const data = gateway.live(id)
      ? "a copy of the user's data"
      : "empty data (the app is new)";

    return `The preview is ready: the user sees ${app.name} in its tab, on ${data}, with Save and Discard. Tell them what to try; only they can save.`;
  };
}
