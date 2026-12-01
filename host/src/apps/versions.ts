// An app's versions, as the studio moves them: the live one, a draft beside it on a copy of the live data, and a
// version tried on a copy before it becomes the draft. The gateway owns the slots each version runs in and the data
// each slot has, so the studio says what should happen to an app and this file does it, never replacing a slot's data
// while the slot runs. Where the data is kept is the runtime's: SQLite files on a self-hosted host (`fileSlotData`
// below), Durable Object facets in Imp's cloud (cloud/src/apps.ts).
import { rmSync } from "node:fs";
import path from "node:path";
import type { AppData } from "./data.ts";
import { type AppInfo, checkSlot, draftSlot } from "./folders.ts";
import type { AppMachine } from "./socket.ts";
import type { Manifest } from "./protocol.ts";

/** Which of an app's versions: the one the agent and the person use, or the preview beside it. */
export type Which = "live" | "draft";

/**
 * Each slot's data, as the versions move it. A copy is named by the runtime (a file on a self-hosted host, a facet in
 * Imp's cloud), and is taken or put back only while nothing runs in the slot it fills.
 */
export type SlotData = {
  /** Fills slot `to` with a copy of slot `from`'s data. */
  readonly copy: (from: string, to: string) => void;
  /** Keeps a copy of a slot's data as `copy`, such as before a save replaces the version that wrote it. */
  readonly snapshot: (slot: string, copy: string) => void;
  /** Fills a slot with the data kept as `copy`. */
  readonly restore: (slot: string, copy: string) => void;
  /** Removes a slot's data. */
  readonly remove: (slot: string) => void;
  /** How many migrations a slot's data has had. */
  readonly schemaVersion: (slot: string) => number;
};

/** The slots' data as SQLite files on a self-hosted host; a copy is made in `scratchDir` before it fills a slot. */
export const fileSlotData = (data: AppData, scratchDir: string): SlotData => ({
  copy(from, to) {
    const scratch = path.join(scratchDir, `${to}.copy`);

    data.copyTo(from, scratch);
    data.replace(to, scratch);
    rmSync(scratch, { force: true });
  },
  snapshot: (slot, copy) => {
    data.copyTo(slot, copy);
  },
  restore: (slot, copy) => {
    data.replace(slot, copy);
  },
  remove: (slot) => {
    data.remove(slot);
  },
  schemaVersion: (slot) => data.schemaVersion(slot),
});

/** A version to go back to: its code, and a copy of its data (absent: the data stays as it is). */
export type Previous = {
  readonly app: AppInfo;
  readonly data?: string | undefined;
};

export type VersionsOptions = {
  readonly machine: Pick<AppMachine, "slots" | "loaded">;
  readonly data: SlotData;
  readonly install: (slot: string, app: AppInfo) => Promise<Manifest>;
  readonly uninstall: (slot: string) => void;
};

export function appVersions(options: VersionsOptions) {
  const { machine, data, install, uninstall } = options;
  const slots = machine.slots();

  const slotOf = (id: string, which: Which) =>
    which === "draft" ? draftSlot(id) : id;

  const dropDraft = (id: string) => {
    uninstall(draftSlot(id));
    data.remove(draftSlot(id));
  };

  return {
    live: (id: string) => slots.get(id),
    draft: (id: string) => slots.get(draftSlot(id)),
    /** The manifest of one of the app's versions, once it loaded. */
    manifest: async (id: string, which: Which) =>
      (await machine.loaded(slotOf(id, which))).manifest,
    /** Tries a version on a copy of the live or the draft data; answers its manifest, or throws why it failed. */
    async trial(app: AppInfo, on: Which) {
      const check = checkSlot(app.id);

      uninstall(check);
      data.copy(slotOf(app.id, on), check);

      try {
        return await install(check, app);
      } finally {
        uninstall(check);
        data.remove(check);
      }
    },
    /** Runs a version as the app's draft: on a fresh copy of the live data, or on the data the draft has. */
    async stage(app: AppInfo, { keepData }: { readonly keepData: boolean }) {
      const draft = draftSlot(app.id);

      if (!keepData) {
        uninstall(draft);
        data.copy(app.id, draft);
      }

      await install(draft, app);
    },
    dropDraft,
    /** Copies the live data to a file, such as before a save replaces the version that wrote it. */
    snapshot: (id: string, copy: string) => {
      data.snapshot(id, copy);
    },
    /** How many migrations the live data has had. */
    schemaVersion: (id: string) => data.schemaVersion(id),
    /**
     * Makes the draft live; the live data takes its migrations as it loads. When it does not start, the version before
     * it runs again on `before`, the copy of the live data taken first, and the error is thrown.
     */
    async promote(id: string, before: string) {
      const draft = slots.get(draftSlot(id));
      const live = slots.get(id);

      if (!draft) {
        throw new Error(`The ${id} app has no preview to save.`);
      }

      try {
        await install(id, draft);
      } catch (error) {
        uninstall(id);

        if (live) {
          data.restore(id, before);

          try {
            await install(id, live);
          } catch {
            // The version from before does not start either: the person hears why the save failed, not this.
          }
        } else {
          data.remove(id);
        }

        throw error;
      }

      dropDraft(id);
    },
    /** Runs an earlier version as the live one again; none removes the app and its data. */
    async restore(id: string, previous: Previous | undefined) {
      uninstall(id);

      if (!previous) {
        data.remove(id);

        return;
      }

      if (previous.data !== undefined) {
        data.restore(id, previous.data);
      }

      await install(id, previous.app);
    },
  };
}
