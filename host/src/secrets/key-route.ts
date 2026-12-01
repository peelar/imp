// How the owner's keys reach the requests they are for, without the agent or an app ever holding one. A self-hosted
// host routes them through mitmproxy, which its addon puts the keys on (egress.ts, inject.py); Imp's cloud puts them on
// in its Durable Object (cloud/src/keys.ts, with inject.ts). The secrets (secrets.ts) see only this.
import type { AppAnswer, AppRequest } from "./app-fetch.ts";
import type { EgressRules } from "./egress-proxy.ts";
import type { Machine } from "../machine/machine.ts";

export type KeyRoute = {
  /** Which key goes on which host's requests, and every key's stand-in; new each time the secrets change. */
  readonly setRules: (rules: EgressRules) => void;
  /** What a command on `machine` needs in its environment for its requests to a key's hosts to get the key. */
  readonly commandEnv: (machine: Machine) => Promise<Record<string, string>>;
  /** Sends a request of an app's or of the host's own, with the key it names put on it and taken out of the answer. */
  readonly send: (request: AppRequest) => Promise<AppAnswer>;
  /** The environment for a program the host runs itself whose requests get the owner's keys, as the backup's git. */
  readonly programEnv: () => Promise<Record<string, string>>;
  /** The agent moved to another machine. */
  readonly disconnect: () => void;
  readonly close: () => void;
};
