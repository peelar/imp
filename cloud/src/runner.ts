// The code that runs an app in Imp's cloud: a Durable Object class the person's Imp loads from a Dynamic Worker,
// beside the app's own module (`app.js`, its server.ts without types), and runs as a facet of itself (apps.ts). The
// facet's SQLite is the app's database, separate from the Imp's own and from every other app's, and kept with them in
// the person's object. It does what a worker on the agent's machine does for a self-hosted host (host/machine/worker.ts)
// and what the host's data.ts does for its database: report the module's manifest, migrate the data, and run
// operations with `app.db` on that database. The app's module can't reach the network: the Dynamic Worker has no
// outbound, and `app.fetch` says the cloud doesn't send app requests yet.
//
// It runs as plain JavaScript in the Dynamic Worker, so it is written here as a module's text. The Imp checks
// everything it answers (apps.ts): the app's module may break any promise below.

/** The runner's module, which imports the app's module as `app.js`. */
export const RUNNER = `import { DurableObject } from "cloudflare:workers";
import definition from "./app.js";

const SYNC = "@sync";
const VERSION = "schemaVersion";

const isFunction = (value) => typeof value === "function";

const why = (cause) => (cause instanceof Error ? cause.message : String(cause));

/** A row as JSON takes it: a BLOB can't be, as on a self-hosted host. */
const plain = (row) => {
  for (const value of Object.values(row)) {
    if (value instanceof ArrayBuffer) {
      throw new Error("The query answered a value that is not a number, a text or null. Select a BLOB as text, such as hex(column).");
    }
  }

  return { ...row };
};

/** The operations' runs by name, and the manifest the Imp checks. */
function load() {
  const app = definition ?? {};
  const runs = new Map();
  const operations = [];

  for (const [name, operation] of Object.entries(app.operations ?? {})) {
    if (!isFunction(operation?.run)) {
      throw new TypeError("the operation " + name + " has no run function");
    }

    runs.set(name, operation.run);
    operations.push({
      name,
      kind: operation.kind,
      description: operation.description,
      params: operation.params,
      agent: operation.agent !== false,
    });
  }

  const { sync } = app;

  if (sync) {
    if (!isFunction(sync.run)) {
      throw new TypeError("sync has no run function");
    }

    runs.set(SYNC, async (_args, context) => {
      await sync.run(context);

      return null;
    });
  }

  return {
    runs,
    manifest: {
      schema: app.schema ?? [],
      operations,
      connections: app.connections,
      every: sync ? (sync.every ?? null) : undefined,
      watch: sync?.watch,
    },
  };
}

export class App extends DurableObject {
  #loaded;

  #load() {
    this.#loaded ??= load();

    return this.#loaded;
  }

  /** What the app's module declares, for the Imp to check. */
  manifest() {
    return this.#load().manifest;
  }

  /** Applies the migrations the data hasn't had yet, all of them or none. */
  migrate(id, schema) {
    const { kv, sql } = this.ctx.storage;
    const version = kv.get(VERSION) ?? 0;

    if (version > schema.length) {
      throw new Error("The " + id + " app's data has " + version + " migrations, but this version of the app has only " + schema.length + ". Keep every migration and add new ones at the end.");
    }

    try {
      this.ctx.storage.transactionSync(() => {
        for (const statement of schema.slice(version)) {
          sql.exec(statement);
        }

        kv.put(VERSION, schema.length);
      });
    } catch (error) {
      throw new Error("The " + id + " app's migrations failed: " + why(error));
    }
  }

  /** Runs an operation: its value, or why it failed, and whether it wrote to the data. */
  async call({ id, name, args, caller }) {
    const { sql } = this.ctx.storage;
    let wrote = false;

    const run = (statement, params) => {
      const cursor = sql.exec(statement, ...params);
      const changes = cursor.rowsWritten;

      wrote ||= changes > 0;

      return { changes, lastInsertRowid: sql.exec("SELECT last_insert_rowid() AS id").one().id };
    };

    const app = Object.freeze({
      id,
      caller,
      fetch: async () => {
        throw new Error("Apps in Imp's cloud can't reach other services yet.");
      },
      db: Object.freeze({
        all: async (statement, ...params) => sql.exec(statement, ...params).toArray().map(plain),
        get: async (statement, ...params) => {
          const [row] = sql.exec(statement, ...params).toArray();

          return row ? plain(row) : null;
        },
        run: async (statement, ...params) => run(statement, params),
        batch: async (statements) =>
          this.ctx.storage.transactionSync(() => statements.map((s) => run(s.sql, s.params ?? []))),
      }),
    });

    try {
      const operation = this.#load().runs.get(name);

      if (!operation) {
        throw new Error(id + " has no operation named " + name);
      }

      const value = await operation(args, app);

      return { ok: true, value: value ?? null, wrote };
    } catch (error) {
      return { ok: false, error: why(error), wrote };
    }
  }
}

export default {};
`;
