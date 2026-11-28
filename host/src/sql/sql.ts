// The SQLite databases the host keeps, behind one synchronous interface that more than one runtime can fill. A
// self-hosted host opens a file with node:sqlite (openSqliteFile); Imp's cloud fills the same interface from a Durable
// Object's own SQLite, whose calls are synchronous too. The parts that keep data in SQLite, an app's
// data and the model credentials, use only this interface, so they run on either.
import { DatabaseSync } from "node:sqlite";
import type { SqlValue } from "../../../sdk/app.ts";

/** One value in a row SQLite answers. */
type SqlCell = null | number | bigint | string | Uint8Array;

/** A row, by column name. Its caller checks it against a schema before using it. */
type SqlRow = Readonly<Record<string, SqlCell>>;

/** What a write changed. */
type SqlRun = {
  readonly changes: number;
  readonly lastInsertRowid: number;
};

export type SqlDatabase = {
  /** Runs statements without parameters, such as a migration. */
  readonly exec: (sql: string) => void;
  /** Every row a query answers. */
  readonly all: (sql: string, params?: readonly SqlValue[]) => SqlRow[];
  /** The first row a query answers, if any. */
  readonly get: (
    sql: string,
    params?: readonly SqlValue[]
  ) => SqlRow | undefined;
  readonly run: (sql: string, params?: readonly SqlValue[]) => SqlRun;
  /** Runs `work` in one transaction: all of its writes or none. */
  readonly transaction: <T>(work: () => T) => T;
  readonly close: () => void;
};

/** A database file, opened with node:sqlite. */
export function openSqliteFile(file: string): SqlDatabase {
  const db = new DatabaseSync(file);

  return {
    exec: (sql) => {
      db.exec(sql);
    },
    all: (sql, params = []) => db.prepare(sql).all(...params),
    get: (sql, params = []) => db.prepare(sql).get(...params),
    run(sql, params = []) {
      const result = db.prepare(sql).run(...params);

      return {
        changes: Number(result.changes),
        lastInsertRowid: Number(result.lastInsertRowid),
      };
    },
    transaction<T>(work: () => T): T {
      db.exec("BEGIN");

      try {
        const value = work();

        db.exec("COMMIT");

        return value;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => {
      db.close();
    },
  };
}
