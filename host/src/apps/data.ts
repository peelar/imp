// Each slot's data: one SQLite database on the host, which the slot's worker reads and writes through the app socket.
// The database's `user_version` counts the migrations it has had.
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { copyJson } from "@earendil-works/chord/json";
import {
  compile,
  int,
  map,
  nul,
  num,
  obj,
  str,
  union,
} from "@earendil-works/pi-schema";
import type { Json, SqlValue } from "../../../sdk/app.ts";
import { openSqliteFile, type SqlDatabase } from "../sql/sql.ts";
import type { SqlRequest } from "./protocol.ts";

const userVersion = compile(obj({ user_version: int() }));
const tableName = compile(obj({ name: str() }));

/** The user's tables in a database: SQLite's own are not the app's data. */
const TABLES =
  "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name";

/** The column a row's rowid is read under, which no app's column is named. */
const KEY = "rowid~";

/** A row of an app's data, by column. */
export type Row = { readonly [column: string]: SqlValue };

/** A slot's rows, by table and then by rowid. */
export type Tables = Map<string, Map<string, Row>>;

/** A row to put into a slot: `row` null deletes it; `expect` is what the slot must still hold. */
export type RowPut = {
  readonly table: string;
  readonly key: string;
  readonly row: Row | null;
  readonly expect?: Row | null | undefined;
};

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** A row of an app's data as SQLite answers it: a table with a BLOB fails, and can't be drafted. */
const plainRow = compile(map(union([nul(), num(), str()])));

function plain(row: ReturnType<SqlDatabase["all"]>[number]): Row {
  if (!plainRow.check(row)) {
    throw new Error("A row holds a value JSON can't, such as a BLOB.");
  }

  return row;
}

/** Every row of every table in a database, by table and rowid. A table without rowids or with a BLOB is left out. */
function readRows(db: SqlDatabase): Tables {
  const tables: Tables = new Map();

  const names = db
    .all(TABLES)
    .flatMap((row) => (tableName.check(row) ? [row.name] : []));

  for (const name of names) {
    try {
      const rows = new Map<string, Row>();

      for (const found of db.all(
        `SELECT rowid AS ${quote(KEY)}, * FROM ${quote(name)}`
      )) {
        const { [KEY]: key, ...row } = found;

        rows.set(String(key), plain(row));
      }

      tables.set(name, rows);
    } catch {
      // A table without rowids, or a value JSON can't hold: it can't be drafted.
    }
  }

  return tables;
}

/** The row a database holds at a table and rowid, if any. */
function rowAt(db: SqlDatabase, table: string, key: string) {
  const found = db.get(`SELECT * FROM ${quote(table)} WHERE rowid = ?`, [
    Number(key),
  ]);

  return found ? plain(found) : null;
}

/** Puts one row: none deletes it. */
function putRow(db: SqlDatabase, put: RowPut) {
  if (put.row === null) {
    db.run(`DELETE FROM ${quote(put.table)} WHERE rowid = ?`, [
      Number(put.key),
    ]);

    return;
  }

  const { row } = put;
  const columns = Object.keys(row);

  db.run(
    `INSERT OR REPLACE INTO ${quote(put.table)} (rowid, ${columns.map(quote).join(", ")}) VALUES (?, ${columns.map(() => "?").join(", ")})`,
    [Number(put.key), ...columns.map((column) => row[column] ?? null)]
  );
}

/**
 * Puts rows in one transaction. A row whose `expect` no longer matches what the database holds is left as it is, and
 * its `<table>:<rowid>` is answered.
 */
function putRowsIn(db: SqlDatabase, puts: readonly RowPut[]) {
  const changedSince: string[] = [];

  db.transaction(() => {
    for (const put of puts) {
      const stale =
        put.expect !== undefined &&
        JSON.stringify(rowAt(db, put.table, put.key)) !==
          JSON.stringify(put.expect);

      if (stale) {
        changedSince.push(`${put.table}:${put.key}`);
      } else {
        putRow(db, put);
      }
    }
  });

  return changedSince;
}

const changeCount = compile(obj({ n: int() }));

export type AppData = ReturnType<typeof openAppData>;

/** Whether the app has data in DATA_DIR/apps, where the gateway keeps it, before the gateway opens any. */
export const hasAppData = (dataDir: string, id: string) =>
  existsSync(path.join(dataDir, "apps", `${id}.sqlite`));

export function openAppData(dir: string) {
  mkdirSync(dir, { recursive: true });

  const file = (slot: string) => path.join(dir, `${slot}.sqlite`);
  const open = new Map<string, SqlDatabase>();

  const database = (slot: string) => {
    const existing = open.get(slot);

    if (existing) {
      return existing;
    }

    const db = openSqliteFile(file(slot));

    open.set(slot, db);

    return db;
  };

  const close = (slot: string) => {
    open.get(slot)?.close();
    open.delete(slot);
  };

  const remove = (slot: string) => {
    close(slot);

    for (const suffix of ["", "-wal", "-shm", "-journal"]) {
      rmSync(`${file(slot)}${suffix}`, { force: true });
    }
  };

  const schemaVersion = (slot: string) => {
    if (!existsSync(file(slot))) {
      return 0;
    }

    const row = database(slot).get("PRAGMA user_version");

    return userVersion.check(row) ? row.user_version : 0;
  };

  return {
    /** The directory the data is kept in. */
    dir,
    has: (slot: string) => existsSync(file(slot)),
    /** The migrations a slot's data has had. */
    schemaVersion,
    /** Applies the migrations of the `id` app that a slot's data has not had yet, all of them or none. */
    migrate(slot: string, id: string, schema: readonly string[]) {
      const db = database(slot);
      const version = schemaVersion(slot);

      if (version > schema.length) {
        throw new Error(
          `The ${id} app's data has ${version} migrations, but this version of the app has only ${schema.length}. Keep every migration and add new ones at the end.`
        );
      }

      if (version === schema.length) {
        return;
      }

      try {
        db.transaction(() => {
          for (const sql of schema.slice(version)) {
            db.exec(sql);
          }

          db.exec(`PRAGMA user_version = ${schema.length}`);
        });
      } catch (error) {
        throw new Error(
          `The ${id} app's migrations failed: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error }
        );
      }
    },
    /** Answers a worker's request, and says whether it changed the data. */
    request(slot: string, request: SqlRequest) {
      const db = database(slot);
      const before = totalChanges(db);
      const value = answer(db, request);

      return { value, wrote: totalChanges(db) !== before };
    },
    /** Copies a slot's data to a file: a consistent copy even while the slot runs. No data copies as no file. */
    copyTo(slot: string, to: string) {
      rmSync(to, { force: true });

      if (existsSync(file(slot))) {
        database(slot).exec(`VACUUM INTO '${to.replaceAll("'", "''")}'`);
      }
    },
    /** Replaces a slot's data with a file's (none: empty data). The slot must not be running. */
    replace(slot: string, from: string | undefined) {
      remove(slot);

      if (from && existsSync(from)) {
        copyFileSync(from, file(slot));
      }
    },
    remove,
    close,
    /** Every row of every table in a slot's data, by table and rowid: what a draft of the data is compared by. */
    rows: (slot: string): Tables =>
      existsSync(file(slot)) ? readRows(database(slot)) : new Map(),
    /** Puts rows into a slot's data (putRowsIn): answers the rows left as they were because they changed since. */
    putRows: (slot: string, puts: readonly RowPut[]) =>
      putRowsIn(database(slot), puts),
    closeAll() {
      for (const db of open.values()) {
        db.close();
      }

      open.clear();
    },
  };
}

function answer(db: SqlDatabase, request: SqlRequest): Json {
  if (request.op === "batch") {
    return db.transaction(() =>
      request.statements.map((statement) =>
        run(db, statement.sql, statement.params ?? [])
      )
    );
  }

  if (request.op === "run") {
    return run(db, request.sql, request.params);
  }

  const rows =
    request.op === "all"
      ? db.all(request.sql, request.params)
      : (db.get(request.sql, request.params) ?? null);

  try {
    // SQLite's rows have no prototype and may hold what JSON cannot; the copy is plain JSON or throws.
    return copyJson(rows);
  } catch (error) {
    throw new Error(
      "The query answered a value that is not a number, a text or null. Select a BLOB as text, such as hex(column).",
      { cause: error }
    );
  }
}

function run(db: SqlDatabase, sql: string, params: readonly SqlValue[]) {
  const { changes, lastInsertRowid } = db.run(sql, params);

  return { changes, lastInsertRowid };
}

function totalChanges(db: SqlDatabase) {
  const row = db.get("SELECT total_changes() AS n");

  return changeCount.check(row) ? row.n : 0;
}
