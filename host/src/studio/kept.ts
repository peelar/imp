// What the studio keeps of each app, and what it moves, whatever keeps and runs them: files under DATA_DIR and the
// gateway on a self-hosted host (code.ts, history.ts), the Imp object's storage and its facets in Imp's cloud
// (cloud/src/studio.ts). The studio's parts use only these.
import type { AppFiles, AppGateway, AppInfo } from "../apps/apps.ts";

/** The versions of an app the studio keeps code of. */
export type Kept = "live" | "draft";

/** The apps' code the studio keeps: what the agent made or changed, and which apps the person installed. */
export type CodeStore = {
  /** Whether any app code is kept: the agent made or changed an app, or the person installed one. */
  readonly any: () => boolean;
  /** Makes these files the app's live version or its draft, in place of the one kept. */
  readonly put: (id: string, kept: Kept, files: AppFiles) => void;
  readonly drop: (id: string, kept: Kept) => void;
  /** Removes everything kept for the app: its versions and its history. */
  readonly remove: (id: string) => void;
  /** Installs an app of Imp's as Imp ships it, in place of anything kept for it. */
  readonly installShipped: (id: string) => void;
  /** Removes everything kept for the app, and remembers that the person does not want it. */
  readonly uninstall: (id: string) => void;
};

/** One saved-over version, named by its app and when the save happened. */
type HistoryEntry = { readonly id: string; readonly at: number };

/** A saved-over version, which Undo restores. */
export type SavedOver = HistoryEntry & {
  /** How many migrations the app's data had. */
  readonly schema: number;
  /** The version's files; undefined when the save made the app. */
  readonly files: AppFiles | undefined;
  /** The copy of the app's data, as the versions name it (SlotData in apps/versions.ts). */
  readonly data: string;
};

/** The versions a save replaced: every one for 48 hours, and the newest one for as long as it is the newest. */
export type VersionHistory = {
  /** The version the app's last save replaced, if any; throws when it is damaged. */
  readonly latest: (id: string) => SavedOver | undefined;
  /**
   * Keeps the app's live version, files and data, before a save replaces it. `live` is undefined when the save makes
   * the app: the entry then says only that there was nothing.
   */
  readonly keep: (
    id: string,
    live: AppFiles | undefined
  ) => HistoryEntry & { readonly data: string };
  /** Forgets one saved-over version: the save failed, or Undo restored it. */
  readonly forget: (entry: HistoryEntry) => void;
  /** Keeps every saved-over version for 48 hours, and the newest one longer. */
  readonly prune: (id: string) => void;
};

export const HISTORY_MS = 48 * 3_600_000;

/** What the agent reads beside its apps, and a new app's files: the guide, the SDK, the app kit and the starter. */
export type StudioGuide = {
  readonly guide: string;
  /** sdk/app.ts, which server.ts is written against. */
  readonly sdk: string;
  /** sdk/kit.ts, which describes every export of the app kit app.tsx uses (`@imp/app`). */
  readonly kit: string;
  /** A new app's files, with `{{id}}` and `{{name}}` in app.json. */
  readonly starter: AppFiles;
  /**
   * Whole apps to start from (client/recipes), each a kind of app people ask for, built the way the guide says: the
   * imp copies the closest one and changes it, so a new app starts finished rather than from a list of notes.
   */
  readonly recipes: readonly Recipe[];
};

/** A recipe: its id, which is its folder's name, and its files. */
export type Recipe = { readonly id: string; readonly files: AppFiles };

/** The apps' code as the studio reads it: what it keeps, and what Imp ships. */
export type StudioCode = {
  readonly store: CodeStore;
  readonly history: VersionHistory;
  /** The apps Imp ships, by id, which the person can install as Imp ships them. */
  readonly shipped: ReadonlyMap<string, AppFiles>;
  /** The server.ts and app.json Imp keeps for the apps it ships whose server code is Imp's (`"server": "imp"`). */
  readonly imp: ReadonlyMap<string, AppFiles>;
  readonly guide: StudioGuide;
};

/** The app's versions the studio moves, and what the shell lists of them: the gateway's, or `versionsOn` a runtime. */
export type StudioGateway = Pick<
  AppGateway,
  | "apps"
  | "live"
  | "draft"
  | "manifest"
  | "trial"
  | "stage"
  | "dropDraft"
  | "schemaVersion"
  | "promote"
  | "restore"
  | "reads"
  | "syncLine"
  | "needs"
>;

/** An app from its files; throws with what to fix (`appInfo`, or `appInfoWith` the runtime's type stripping). */
export type ReadApp = (files: AppFiles, id: string) => Promise<AppInfo>;
