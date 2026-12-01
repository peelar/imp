// One person's secrets in Imp's cloud: the host's own secrets context (host/src/secrets) on the parts their Durable
// Object provides, in place of a self-hosted host's OpenBao, mitmproxy and files. The vault is vault.ts. The key route
// puts a key on a request of an app's or a connection's in the object itself, as inject.py does in mitmproxy
// (host/src/secrets/inject.ts). Commands on the imp's computer get only their stand-ins for now: ending their TLS
// needs agentd to hand the object the plain request (docs/cloud.md, What is left). The records live in the object's
// key-value storage.
import type { Registry } from "@earendil-works/pi-durable";
import type { Topics } from "../../host/src/live/live.ts";
import type { Machine } from "../../host/src/machine/machine.ts";
import {
  type EgressRules,
  type KeyRoute,
  type RecordStore,
  secretsOn,
  sendWithKeys,
} from "../../host/src/secrets/secrets.ts";
import { objectVault } from "./vault.ts";

/** The records' two lists in the object's key-value storage; a damaged one reads as none. */
function objectRecords(storage: DurableObjectStorage): RecordStore {
  const key = (name: string) => `secrets:${name}`;

  return {
    read: (name, listed) => {
      const kept: unknown = storage.kv.get(key(name));

      return listed.check(kept) ? kept : [];
    },
    write: (name, list) => {
      storage.kv.put(key(name), list);
    },
  };
}

export type CloudSecretsOptions = {
  readonly storage: DurableObjectStorage;
  /** SECRETS_KEY, which seals every person's data key. */
  readonly secret: string;
  readonly topics: Topics;
  readonly registry: Registry;
  readonly machine: () => Promise<Machine>;
};

export function cloudSecrets({
  storage,
  secret,
  ...shared
}: CloudSecretsOptions) {
  const vault = objectVault(storage, secret);

  return secretsOn({
    ...shared,
    vault,
    records: objectRecords(storage),
    route: (onUse): KeyRoute => {
      let rules: EgressRules = { hosts: {}, standIns: {} };

      return {
        setRules: (next) => {
          rules = next;
        },
        commandEnv: async () => ({}),
        send: async (request) =>
          await sendWithKeys(request, {
            rules,
            value: async (name) => (await vault.read(name)).value ?? "",
            onUse,
          }),
        programEnv: async () => ({}),
        disconnect: () => {
          // The computer's commands keep no connection to the object.
        },
        close: () => {
          // Nothing of its own to close.
        },
      };
    },
  });
}

export type CloudSecrets = ReturnType<typeof cloudSecrets>;
