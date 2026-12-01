// The vault for one person's secrets in Imp's cloud, in their Durable Object (docs/cloud.md, Secrets): what a
// self-hosted host keeps in OpenBao (host/src/secrets/vault.ts). Envelope encryption: each secret's fields are
// encrypted with AES-GCM under the person's own data key, bound to the secret's name, and the data key is kept wrapped
// by a key derived from SECRETS_KEY, the Worker's secret, so the object's storage alone reads nothing. A description
// (kind, hosts, stand-in) is kept beside the value in the clear, as OpenBao keeps its metadata: names, never values.
//
// Only the key route (keys.ts, through host/src/secrets/inject.ts) and a sign-in read a value back (AGENTS.md).
import { compile, map, str } from "@earendil-works/pi-schema";
import type { StoredSecret, Vault } from "../../host/src/secrets/secrets.ts";

/** Where the person's data key is kept, wrapped, in the object's key-value storage. */
const DATA_KEY = "secrets:dataKey";

const SCHEMA = `CREATE TABLE IF NOT EXISTS secrets (
  name TEXT PRIMARY KEY,
  iv BLOB,
  fields BLOB,
  meta TEXT NOT NULL,
  created TEXT NOT NULL,
  updated TEXT NOT NULL
)`;

const metaJson = compile(map(str()));
const fieldsJson = compile(map(str()));

type Wrapped = { readonly iv: ArrayBuffer; readonly key: ArrayBuffer };

type Row = {
  readonly name: string;
  readonly iv: ArrayBuffer | null;
  readonly fields: ArrayBuffer | null;
  readonly meta: string;
  readonly created: string;
  readonly updated: string;
};

const text = new TextEncoder();

/** The key that wraps every person's data key, derived from SECRETS_KEY. */
async function wrappingKey(secret: string) {
  const base = await crypto.subtle.importKey(
    "raw",
    text.encode(secret),
    "HKDF",
    false,
    ["deriveKey"]
  );

  return await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: text.encode("imp-cloud-secrets"),
      info: text.encode("data-key-wrap"),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

const iv = () => crypto.getRandomValues(new Uint8Array(12));

/** The person's data key: unwrapped from storage, or made and kept wrapped the first time. */
async function dataKey(storage: DurableObjectStorage, secret: string) {
  const wrapping = await wrappingKey(secret);
  const kept = storage.kv.get<Wrapped>(DATA_KEY);

  if (kept) {
    const raw = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: kept.iv },
      wrapping,
      kept.key
    );

    return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  }

  const raw = crypto.getRandomValues(new Uint8Array(32));
  const wrapIv = iv();

  storage.kv.put<Wrapped>(DATA_KEY, {
    iv: wrapIv.buffer,
    key: await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: wrapIv },
      wrapping,
      raw
    ),
  });

  return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

const described = (row: Row): StoredSecret => {
  const meta: unknown = JSON.parse(row.meta);

  return {
    name: row.name,
    meta: metaJson.check(meta) ? meta : {},
    created: row.created,
    updated: row.updated,
  };
};

/** The vault in `storage`, its values sealed with SECRETS_KEY (`secret`). */
export function objectVault(
  storage: DurableObjectStorage,
  secret: string
): Vault {
  const { sql } = storage;

  sql.exec(SCHEMA);

  let key: Promise<CryptoKey> | undefined;

  const sealing = async () => {
    key ??= dataKey(storage, secret);

    return await key;
  };

  const rows = (where = "", ...params: string[]) =>
    sql
      .exec<Row>(`SELECT * FROM secrets ${where} ORDER BY name`, ...params)
      .toArray();

  return {
    state: () => ({ status: "ready", error: "" }),
    list: async () => rows().map(described),
    async put(name, stored, meta) {
      const now = new Date().toISOString();
      const [had] = rows("WHERE name = ?", name);
      let sealed: { iv: Uint8Array; fields: ArrayBuffer } | undefined;

      if (stored) {
        const fieldsIv = iv();

        sealed = {
          iv: fieldsIv,
          fields: await crypto.subtle.encrypt(
            // Bound to its name: a value moved to another row doesn't open.
            {
              name: "AES-GCM",
              iv: fieldsIv,
              additionalData: text.encode(name),
            },
            await sealing(),
            text.encode(JSON.stringify(stored))
          ),
        };
      }

      sql.exec(
        `INSERT INTO secrets (name, iv, fields, meta, created, updated) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (name) DO UPDATE SET iv = excluded.iv, fields = excluded.fields, meta = excluded.meta,
         updated = excluded.updated`,
        name,
        sealed?.iv ?? had?.iv ?? null,
        sealed?.fields ?? had?.fields ?? null,
        JSON.stringify(meta),
        had?.created ?? now,
        now
      );
    },
    async remove(name) {
      sql.exec("DELETE FROM secrets WHERE name = ?", name);
    },
    async read(name) {
      const [row] = rows("WHERE name = ?", name);

      if (!row?.iv || !row.fields) {
        throw new Error(`There is no secret named ${name}.`);
      }

      const opened = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: row.iv, additionalData: text.encode(name) },
        await sealing(),
        row.fields
      );

      const fields: unknown = JSON.parse(new TextDecoder().decode(opened));

      if (!fieldsJson.check(fields)) {
        throw new Error(`The secret ${name} can't be read.`);
      }

      return fields;
    },
    close: () => {
      // The object's storage closes with the object.
    },
  };
}
