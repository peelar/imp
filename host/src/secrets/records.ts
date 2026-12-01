// What the host keeps about the secrets beside the vault: the keys the imp asked for and the owner has not answered,
// and the latest uses of each secret. Names, hosts and times only; no value is ever written here. A self-hosted host
// keeps them in files (fileRecords), Imp's cloud in the person's Durable Object:
//
//   DATA_DIR/secrets-requests.json   the open requests ("requests")
//   DATA_DIR/secrets-uses.json       the newest 200 uses ("uses")
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import {
  arr,
  compile,
  int,
  obj,
  opt,
  str,
  type Validator,
} from "@earendil-works/pi-schema";
import type { EgressUse } from "./egress-proxy.ts";
import { readKept } from "../datadir/datadir.ts";

const USES_KEPT = 200;

/**
 * A key or login the imp asked the owner for, with everything but the value filled in: for "other", the hosts
 * (comma-separated), header, word before the key and variable; for a login, the site and, when the imp knows it, the
 * username. "" where it does not apply. `conversation` is the chat that asked, where its card shows ("" for a request
 * written before requests kept it, which only Settings shows).
 */
export type KeyRequest = {
  readonly id: string;
  readonly conversation: string;
  readonly name: string;
  readonly service: string;
  readonly why: string;
  readonly host: string;
  readonly header: string;
  readonly prefix: string;
  readonly envName: string;
  readonly username: string;
};

/** One use of a secret, and when the host recorded it. */
export type RecordedUse = EgressUse & {
  readonly id: string;
  readonly at: string;
};

// Requests written before the imp filled in the rest of the form lack the last four, and older ones the chat.
const requestsJson = compile(
  arr(
    obj({
      id: str(),
      conversation: opt(str()),
      name: str(),
      service: str(),
      why: str(),
      host: str(),
      header: opt(str()),
      prefix: opt(str()),
      envName: opt(str()),
      username: opt(str()),
    })
  )
);

const usesJson = compile(
  arr(
    obj({
      secret: str(),
      method: str(),
      host: str(),
      path: str(),
      status: int(),
      error: str(),
      app: opt(str()),
      id: str(),
      at: str(),
    })
  )
);

/** Where the records' two lists are kept, by name: none read back when missing or damaged. */
export type RecordStore = {
  readonly read: <T>(name: "requests" | "uses", listed: Validator<T[]>) => T[];
  readonly write: (name: "requests" | "uses", list: readonly object[]) => void;
};

/** The records' lists in files in DATA_DIR, which the host wrote. */
export function fileRecords(dataDir: string): RecordStore {
  const file = (name: string) => path.join(dataDir, `secrets-${name}.json`);

  return {
    read: (name, listed) =>
      readKept(file(name), listed, (problem) => {
        console.error(`secrets: ${problem}`);
      }) ?? [],
    write: (name, list) => {
      writeFileSync(file(name), JSON.stringify(list), { mode: 0o600 });
    },
  };
}

export function secretRecords(store: RecordStore) {
  let uses: readonly RecordedUse[] = store.read("uses", usesJson);

  let requests: readonly KeyRequest[] = store
    .read("requests", requestsJson)
    .map((request) => ({
      ...request,
      conversation: request.conversation ?? "",
      header: request.header ?? "",
      prefix: request.prefix ?? "",
      envName: request.envName ?? "",
      username: request.username ?? "",
    }));

  const keepRequests = (next: readonly KeyRequest[]) => {
    requests = next;
    store.write("requests", requests);
  };

  return {
    /** Oldest first. */
    uses: () => uses,
    requests: () => requests,
    used: (use: EgressUse) => {
      uses = [
        ...uses,
        { ...use, id: randomUUID(), at: new Date().toISOString() },
      ].slice(-USES_KEPT);
      store.write("uses", uses);
    },
    /** The imp asks for a key; a request for the same name from the same chat replaces the earlier one. */
    ask: (request: Omit<KeyRequest, "id">) => {
      keepRequests([
        ...requests.filter(
          (open) =>
            open.name !== request.name ||
            open.conversation !== request.conversation
        ),
        { id: randomUUID(), ...request },
      ]);
    },
    /** The owner added the key `name`, which answers every chat that asked for it. */
    answered: (name: string) => {
      keepRequests(requests.filter((open) => open.name !== name));
    },
    /** The owner turned request `id` down. */
    dismiss: (id: string) => {
      keepRequests(requests.filter((open) => open.id !== id));
    },
  };
}
