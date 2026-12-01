// Where apps are made. The agent writes an app's folder in its own workspace and asks for a preview; the studio
// takes the folder from the machine (nothing else crosses over), tries its server code on a copy of the data, builds
// its screen, and only then makes it the app's draft, which the shell shows in the app's tab with Save and Discard. Only the person saves: Save makes the draft live and keeps the version before it, which Undo restores
// for 48 hours.
//
// This module puts the studio together and gives the host its handle on it. The parts:
//   workspace.ts   an app's folder between the agent's workspace and the host
//   preview.ts     the agent's preview: check the workspace's version and make it the draft
//   decisions.ts   the person's Save, Discard and Undo
//   installs.ts    the person's Install and Uninstall
//   tools.ts       the agent's tools and its prompt section
//   kept.ts        what the studio keeps and moves, whatever keeps and runs it: Imp's cloud keeps its own
//   code.ts        the code a self-hosted host keeps: code/<id>/live/ and code/<id>/draft/ under DATA_DIR
//   history.ts     the versions a save replaced there: code/<id>/history/<ms>/
//   screens.ts     each app's screen (app.tsx), built on its own into the script the shell's frame runs
import type { Context } from "@earendil-works/chord/context";
import type { Registry } from "@earendil-works/pi-durable";
import type { AppFiles, AppInfo } from "../apps/apps.ts";
import type { Topics } from "../live/live.ts";
import { codeFolders, guideOnDisk, impServers, shippedApps } from "./code.ts";
import { appDecisions } from "./decisions.ts";
import { appInstalls } from "./installs.ts";
import { versionHistory, type VersionHistoryOptions } from "./history.ts";
import type { ReadApp, StudioCode, StudioGateway } from "./kept.ts";
import {
  appPictures,
  type PictureFiles,
  type PicturesOptions,
} from "./pictures.ts";
import { appPreview } from "./preview.ts";
import {
  brokenScreen,
  type BuiltScreen,
  type Esbuild,
  screenCache,
  type ScreenSource,
  screenHash,
} from "./screens.ts";
import { APPS_TOPIC } from "./shell.ts";
import { studioTools } from "./tools.ts";
import { type AgentFiles, agentWorkspace } from "./workspace.ts";

export { guideOnDisk, storedApps, withImpServer } from "./code.ts";

export { APPS_TOPIC, appsSource, studioCalls } from "./shell.ts";

export { buildScreen } from "./screens.ts";

export { lineBreaks } from "./look.ts";

export type { Esbuild } from "./screens.ts";

export type {
  CodeStore,
  SavedOver,
  StudioCode,
  StudioGateway,
  VersionHistory,
} from "./kept.ts";

export { HISTORY_MS } from "./kept.ts";

export type StudioOptions = {
  readonly code: StudioCode;
  readonly gateway: StudioGateway;
  /** Reads an app from its files, stripping server.ts's types as the runtime can. */
  readonly readApp: ReadApp;
  /** Builds the apps' screens. */
  readonly build: Esbuild;
  /** Screens built before, such as the cloud's copies of the apps Imp ships. */
  readonly screens?: readonly BuiltScreen[] | undefined;
  readonly topics: Topics;
  readonly registry: Registry;
  /** The agent's files, and where it works on them: the current computer's, which the owner may switch. */
  readonly files: () => AgentFiles & PictureFiles;
  readonly workspace: () => string;
  readonly context: Context;
  /** A file of the client's build, which the imp's pictures of a preview load the app frame from. */
  readonly clientFile: PicturesOptions["clientFile"];
  /** Answers a read of the version of an app the shell shows, as the shell's frame asks it. */
  readonly readShown: PicturesOptions["read"];
  readonly drafts: readonly AppInfo[];
  /** A save or an undo changed an app's live code, said in words such as "Save Todos" (the backup commits it). */
  readonly liveChanged: (what: string) => void;
  /** The agent previewed an app (the chats hear it, and the chat it was at work in sits beside the app). */
  readonly previewed: (id: string) => Promise<void>;
  readonly log?: ((message: string) => void) | undefined;
};

/** One change at a time: previews, saves, discards and undos each swap versions. */
function oneAtATime() {
  let queue: Promise<unknown> = Promise.resolve();

  return async <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work);

    // Whoever asked for the work hears how it went; the next in line only waits for it to end.
    queue = Promise.allSettled([run]);

    return await run;
  };
}

export type Studio = ReturnType<typeof studio>;

/** The files of the version of an app the shell shows: its draft, else its live one. */
const shownFiles = (gateway: StudioGateway, id: string): AppFiles | undefined =>
  (gateway.draft(id) ?? gateway.live(id))?.files;

/**
 * An app as the shell lists it: its draft and undo, what it reads, how its sync went, the key it waits for, and the
 * screen it shows, by its hash, so an open frame loads a new one when it changes.
 */
const tile = (
  {
    gateway,
    decisions,
  }: {
    readonly gateway: StudioGateway;
    readonly decisions: ReturnType<typeof appDecisions>;
  },
  app: ReturnType<StudioGateway["apps"]>[number]
) => ({
  ...app,
  draft: gateway.draft(app.id) !== undefined,
  screen: screenHash(shownFiles(gateway, app.id) ?? { "app.tsx": "" }),
  undo: decisions.undoKind(app.id),
  reads: gateway.reads(app.id),
  sync: gateway.syncLine(app.id),
  needs: gateway.needs(app.id),
});

export function studio(options: StudioOptions) {
  const { gateway, topics, previewed } = options;

  const log =
    options.log ??
    ((message) => {
      console.log(message);
    });

  const appsChanged = () => {
    topics.changed(APPS_TOPIC);
  };

  const { store: folders, history, shipped, imp, guide } = options.code;
  const { readApp } = options;

  const screens = screenCache(options.build, options.screens);

  const workspace = agentWorkspace({
    guide,
    files: options.files,
    workspace: options.workspace,
    context: options.context,
  });

  // What a preview and a decision both change: the code and the apps the shell lists.
  const versions = { gateway, folders, imp, readApp, appsChanged };
  const preview = appPreview({ ...versions, screens, workspace, previewed });
  const serial = oneAtATime();

  const decisions = appDecisions({ ...versions, history });
  const installs = appInstalls({ ...versions, shipped, log });

  const nameOf = (id: string) =>
    gateway.apps().find((app) => app.id === id)?.name;

  /**
   * A decision of the person's, one change at a time. One that changes the live code says so in words, such as
   * "Save Todos", for the backup to commit: the app's name from before, as an undo or an uninstall removes the app.
   */
  const decide =
    (work: (id: string) => Promise<void>, said?: (name: string) => string) =>
    async (id: string) => {
      const before = nameOf(id);

      await serial(async () => {
        await work(id);
      });

      if (said) {
        options.liveChanged(said(before ?? nameOf(id) ?? id));
      }
    };

  const pictures = appPictures({
    files: options.files,
    context: options.context,
    clientFile: options.clientFile,
    read: options.readShown,
  });

  /** Pictures of the screen the app shows, as the imp looks at them. */
  const look = async (id: string) => {
    const files = shownFiles(gateway, id);

    if (!files) {
      throw new Error(`There is no ${id} app to look at; preview it first.`);
    }

    return await pictures(id, (await screens.get(id, files)).code);
  };

  options.registry.install(
    studioTools({
      gateway,
      guide,
      workspace,
      workspaceDir: options.workspace,
      shipped,
      preview: async (id) => await serial(async () => await preview(id)),
      look,
    })
  );

  /** The screen built from `source`, or one that shows why it no longer builds. */
  const built = async (id: string, source: ScreenSource) => {
    try {
      return await screens.get(id, source);
    } catch (error) {
      return brokenScreen(
        error instanceof Error ? error.message : String(error)
      );
    }
  };

  return {
    /** The apps for the shell, as `tile` shows each one. */
    state: () => gateway.apps().map((app) => tile({ gateway, decisions }, app)),
    /** Whether the onboarding still shows the person their first app: the host never had an app. */
    introduceApps: () => !folders.any(),
    /**
     * The script of the screen the app shows (its draft's, else its live one's), for the shell's frame; undefined for an
     * app there is none of. A screen that no longer builds shows why in its place.
     */
    async screen(id: string) {
      const files = shownFiles(gateway, id);

      return files ? await built(id, files) : undefined;
    },
    save: decide(decisions.save, (name) => `Save ${name}`),
    discard: decide(decisions.discard),
    undo: decide(decisions.undo, (name) => `Undo the last save of ${name}`),
    install: decide(installs.install, (name) => `Install ${name}`),
    uninstall: decide(installs.uninstall, (name) => `Uninstall ${name}`),
    /** Starts the drafts. */
    async start() {
      await Promise.all(
        options.drafts.map(async (app) => {
          try {
            await gateway.stage(app, { keepData: true });
          } catch (error) {
            log(`studio: draft ${app.id}: ${String(error)}`);
          }
        })
      );
    },
  };
}

/** The apps' code a self-hosted host keeps, under DATA_DIR/code, and the repository's apps. */
export function codeOnDisk({
  dataDir,
  repoAppsDir,
  data,
}: {
  readonly dataDir: string;
  /** The repository's apps (client/apps). */
  readonly repoAppsDir: string;
  readonly data: VersionHistoryOptions["data"];
}): StudioCode {
  const folders = codeFolders(dataDir);

  return {
    store: folders,
    history: versionHistory({ folders, data }),
    shipped: shippedApps(repoAppsDir),
    imp: impServers(repoAppsDir),
    guide: guideOnDisk(),
  };
}
