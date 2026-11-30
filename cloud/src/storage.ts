// What the host's parts keep, filled from one person's Durable Object: the SQL interface the model credentials use
// (host/src/sql/sql.ts) on the object's own SQLite, and the list of conversations, the chosen ChatGPT model and the
// ChatGPT installation ID in its key-value storage. Both are
// synchronous there, as on a self-hosted host, and both live only in that person's object.
import type { HostId, ModelChoice } from "../../host/src/account/account.ts";
import type { IndexStore } from "../../host/src/chats/chats.ts";
import type { SqlDatabase } from "../../host/src/sql/sql.ts";

type Cell = ArrayBuffer | string | number | null;

/** SQLite's blobs come back as ArrayBuffers here, and as Uint8Arrays from node:sqlite, which the interface keeps. */
const cell = (value: Cell) =>
  value instanceof ArrayBuffer ? new Uint8Array(value) : value;

const row = (found: Record<string, Cell>) =>
  Object.fromEntries(
    Object.entries(found).map(([name, value]) => [name, cell(value)])
  );

/** The object's SQLite as the host's SqlDatabase. Closing it is the object's to do, so `close` does nothing. */
export function objectSql(storage: DurableObjectStorage): SqlDatabase {
  const { sql } = storage;

  return {
    exec(statements) {
      sql.exec(statements);
    },
    all: (query, params = []) =>
      sql
        .exec<Record<string, Cell>>(query, ...params)
        .toArray()
        .map(row),
    get(query, params = []) {
      const [first] = sql
        .exec<Record<string, Cell>>(query, ...params)
        .toArray();

      return first ? row(first) : undefined;
    },
    run(query, params = []) {
      const { rowsWritten } = sql.exec(query, ...params);

      const last = sql
        .exec<{ id: number }>("SELECT last_insert_rowid() AS id")
        .one();

      return { changes: rowsWritten, lastInsertRowid: last.id };
    },
    transaction: (work) => storage.transactionSync(work),
    close() {
      // The object's storage outlives every user of it.
    },
  };
}

/** The list of conversations, under one key of the object's storage. */
export const objectIndex = (storage: DurableObjectStorage): IndexStore => ({
  read: () => storage.kv.get<string>("conversations"),
  write(json) {
    storage.kv.put("conversations", json);
  },
});

/** The ChatGPT model the person chose, under one key of the object's storage. */
export const objectChoice = (storage: DurableObjectStorage): ModelChoice => ({
  read: () => storage.kv.get<string>("chatgpt-model") ?? "",
  write(id) {
    storage.kv.put("chatgpt-model", id);
  },
});

/** This person's Imp as OpenAI knows it, under one key of the object's storage: made the first time it is asked for. */
export const objectHostId =
  (storage: DurableObjectStorage): HostId =>
  () => {
    const kept = storage.kv.get<string>("chatgpt-host-id");

    if (kept) {
      return kept;
    }

    const made = crypto.randomUUID();

    storage.kv.put("chatgpt-host-id", made);

    return made;
  };
