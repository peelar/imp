// Drafts of an app's data: where a batch of the imp's changes to the person's data lands, for them to review row by row
// before any of it is live. A draft is two copies of the live data taken at once: `<id>~base`, kept as it was, and
// `<id>~changes`, where the live code runs the imp's writes. Comparing the two gives each change, with the reason the
// imp gave for the write that made it.
//
// Save puts a changed row into the live data only if the live row is still what the draft started from. A row that
// changed in the app since stays in the draft, marked, with what the app holds now as its "before", so the person
// looks at it again; saving again puts it in. Only apps/data.ts opens the files.
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { arr, compile, map, obj, str } from "@earendil-works/pi-schema";
import type { Caller, Json } from "../../../sdk/app.ts";
import { readKept } from "../datadir/datadir.ts";
import type { AppData, Row, Tables } from "./data.ts";
import type { AppInfo } from "./folders.ts";
import type { Args } from "./protocol.ts";

/** The topic that changes when a draft of an app's data does. */
export const CHANGES_TOPIC = "apps:changes";

/** The slot the imp's writes to a draft of app `id`'s data run in. */
const changesSlot = (id: string) => `${id}~changes`;

/** The copy of the live data a draft started from. */
const baseSlot = (id: string) => `${id}~base`;

type Kind = "added" | "changed" | "removed";

/** One row a draft changes, by `<table>:<rowid>`. */
type Change = {
  readonly key: string;
  readonly table: string;
  readonly kind: Kind;
  readonly before: Row | null;
  readonly after: Row | null;
  /** Why the imp made the write that changed it, in its words. */
  readonly reason: string;
  /** The row changed in the app after the draft was made: `before` is what the app holds now. */
  readonly changedSince: boolean;
};

/** A draft of an app's data, as the person reviews it. */
export type Draft = {
  readonly app: string;
  readonly name: string;
  readonly changes: readonly Change[];
};

type Difference = Pick<Change, "table" | "kind" | "before" | "after">;

/** What a draft keeps beside its data: each change's reason, and the rows that changed in the app since. */
const notesFile = compile(
  obj({ reasons: map(str()), changedSince: arr(str()) })
);

type Notes = { reasons: Record<string, string>; changedSince: string[] };

export type ChangesOptions = {
  readonly data: AppData;
  /** Where the gateway keeps the apps' data, beside which a draft keeps its notes. */
  readonly dir: string;
  /** The saved apps. */
  readonly apps: () => readonly AppInfo[];
  /** The version running in a slot, if any. */
  readonly running: (slot: string) => AppInfo | undefined;
  readonly install: (slot: string, app: AppInfo) => Promise<void>;
  readonly uninstall: (slot: string) => void;
  readonly call: (call: {
    readonly slot: string;
    readonly name: string;
    readonly args: Args;
    readonly caller: Caller;
  }) => Promise<Json>;
  /** A draft of app `id` changed; `live` when its live data did too. */
  readonly changed: (id: string, live: boolean) => void;
  readonly log: (message: string) => void;
};

const kindOf = (before: Row | null, after: Row | null): Kind => {
  if (before === null) {
    return "added";
  }

  return after === null ? "removed" : "changed";
};

/** Every row two copies of the data differ in, by `<table>:<rowid>`. */
function compare(base: Tables, changed: Tables) {
  const found = new Map<string, Difference>();

  for (const table of new Set([...base.keys(), ...changed.keys()])) {
    const before = base.get(table) ?? new Map<string, Row>();
    const after = changed.get(table) ?? new Map<string, Row>();

    for (const key of new Set([...before.keys(), ...after.keys()])) {
      const was = before.get(key) ?? null;
      const now = after.get(key) ?? null;

      if (JSON.stringify(was) !== JSON.stringify(now)) {
        found.set(`${table}:${key}`, {
          table,
          kind: kindOf(was, now),
          before: was,
          after: now,
        });
      }
    }
  }

  return found;
}

const rowidOf = (key: string) => key.slice(key.lastIndexOf(":") + 1);

/** The notes a draft keeps beside its data, in DATA_DIR/apps/<id>.changes.json. */
function draftNotes(dir: string, log: (message: string) => void) {
  const file = (id: string) => path.join(dir, `${id}.changes.json`);

  return {
    read: (id: string): Notes => {
      const kept = readKept(file(id), notesFile, log);

      return {
        reasons: { ...kept?.reasons },
        changedSince: [...(kept?.changedSince ?? [])],
      };
    },
    write: (id: string, notes: Notes) => {
      writeFileSync(file(id), JSON.stringify(notes));
    },
    remove: (id: string) => {
      rmSync(file(id), { force: true });
    },
  };
}

/** The two copies a draft keeps, and the reviewed draft they make with its notes. */
function draftCopies(options: ChangesOptions) {
  const { data } = options;
  const notes = draftNotes(options.dir, options.log);
  const has = (id: string) => data.has(baseSlot(id));

  const differences = (id: string) =>
    compare(data.rows(baseSlot(id)), data.rows(changesSlot(id)));

  const live = (id: string) => {
    const app = options.apps().find((saved) => saved.id === id);

    if (!app) {
      throw new Error(`There is no ${id} app.`);
    }

    return app;
  };

  const draftOf = (id: string): Draft | undefined => {
    if (!has(id)) {
      return undefined;
    }

    const { reasons, changedSince } = notes.read(id);
    const since = new Set(changedSince);

    const changes = [...differences(id)].map(([key, change]) => ({
      key,
      ...change,
      reason: reasons[key] ?? "",
      changedSince: since.has(key),
    }));

    return { app: id, name: live(id).name, changes };
  };

  /** A draft of the app's data, made from the live data if it has none, with the live code running on it. */
  const open = async (id: string) => {
    const app = live(id);

    if (!has(id)) {
      const scratch = path.join(options.dir, `${id}.draft-copy`);

      data.copyTo(id, scratch);
      data.replace(baseSlot(id), scratch);
      data.replace(changesSlot(id), scratch);
      rmSync(scratch, { force: true });
      notes.write(id, { reasons: {}, changedSince: [] });
    }

    // A saved change to the app's code runs on the draft too.
    if (options.running(changesSlot(id))?.hash !== app.hash) {
      await options.install(changesSlot(id), app);
    }
  };

  const discard = (id: string) => {
    options.uninstall(changesSlot(id));
    data.remove(changesSlot(id));
    data.remove(baseSlot(id));
    notes.remove(id);
    options.changed(id, false);
  };

  return { notes, has, differences, live, draftOf, open, discard };
}

/**
 * Puts a draft's changes into the live data: each row the app still holds as the draft found it. The rows that changed
 * since stay, and the draft then starts from what the app holds, so saving again puts them in.
 */
function saveDraft(
  options: ChangesOptions,
  copies: ReturnType<typeof draftCopies>,
  id: string
) {
  const { data } = options;
  const draft = copies.draftOf(id);

  if (!draft) {
    throw new Error(`The ${copies.live(id).name} app has no draft to save.`);
  }

  const changedSince = data.putRows(
    id,
    draft.changes.map((change) => ({
      table: change.table,
      key: rowidOf(change.key),
      row: change.after,
      expect: change.before,
    }))
  );

  if (changedSince.length === 0) {
    copies.discard(id);
    options.changed(id, true);

    return [];
  }

  const since = new Set(changedSince);
  const now = data.rows(id);

  data.putRows(
    baseSlot(id),
    draft.changes.map((change) => ({
      table: change.table,
      key: rowidOf(change.key),
      row: since.has(change.key)
        ? (now.get(change.table)?.get(rowidOf(change.key)) ?? null)
        : change.after,
    }))
  );

  copies.notes.write(id, {
    reasons: copies.notes.read(id).reasons,
    changedSince,
  });
  options.changed(id, true);

  return changedSince;
}

export function appChanges(options: ChangesOptions) {
  const copies = draftCopies(options);

  return {
    /** Every app's draft of its data that has changes, for the person to review. */
    state: (): Draft[] =>
      options.apps().flatMap((app) => {
        const draft = copies.draftOf(app.id);

        return draft && draft.changes.length > 0 ? [draft] : [];
      }),
    /**
     * Runs an operation of the live code on the app's draft of its data, making the draft first. Each row the run
     * changes takes `reason`. A read reads the draft, so the imp sees what it proposed.
     */
    run: async (call: {
      readonly app: string;
      readonly name: string;
      readonly args: Args;
      readonly caller: Caller;
      readonly reason: string;
    }) => {
      await copies.open(call.app);

      const before = copies.differences(call.app);

      const value = await options.call({
        slot: changesSlot(call.app),
        name: call.name,
        args: call.args,
        caller: call.caller,
      });

      const next = copies.notes.read(call.app);

      for (const [key, change] of copies.differences(call.app)) {
        if (JSON.stringify(before.get(key)) !== JSON.stringify(change)) {
          next.reasons[key] = call.reason;
        }
      }

      copies.notes.write(call.app, next);
      options.changed(call.app, false);

      return value;
    },
    /** Saves the draft (saveDraft); answers the rows that changed in the app since, which stay in it. */
    save: (id: string) => saveDraft(options, copies, id),
    /** Takes one row's change out of the draft; a draft that then changes nothing goes. */
    revert: (id: string, key: string) => {
      const change = copies
        .draftOf(id)
        ?.changes.find((found) => found.key === key);

      if (!change) {
        return;
      }

      options.data.putRows(changesSlot(id), [
        { table: change.table, key: rowidOf(key), row: change.before },
      ]);

      if (copies.differences(id).size === 0) {
        copies.discard(id);
      } else {
        options.changed(id, false);
      }
    },
    discard: (id: string) => {
      if (copies.has(id)) {
        copies.discard(id);
      }
    },
  };
}
