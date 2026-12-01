// The egress proxy: how the agent uses the owner's secrets without holding them. Commands on the machine get a
// stand-in and send their HTTPS requests to agentd's proxy there (machine/runtime.ts, egressEnv). agentd sends the
// requests for a secret's hosts to the host, over a stream socket the host opens to it (the machine cannot reach the
// host, but the host reaches every machine); the host passes each stream to mitmproxy on its loopback
// (egress-proxy.ts). mitmproxy ends TLS with Imp's own CA, which agentd adds to the machine's CA bundle, and its addon
// (inject.py) puts the secret on the request and takes it out of the response. The host records each use.
//
// agentd's proxy takes a request only with the proxy password, which the host puts in the commands' proxy variables
// and sends the proxy as a hash. The app workers run in agentd's process and get neither, so app code cannot ride on the
// owner's secrets, or on the proxy at all.
//
// This file owns the host's sockets to the machine: the control socket, and one stream socket per tunnel.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createWebSocketStream, type RawData, WebSocket } from "ws";
import {
  type EgressRules,
  type EgressUse,
  type MitmProxy,
  mitmProxy,
} from "./egress-proxy.ts";
import type { Endpoint, Machine } from "../machine/machine.ts";
import {
  type FromEgress,
  fromEgressCheck,
  type ToEgress,
} from "./egress-protocol.ts";
import { type AppRequest, sendAppRequest } from "./app-fetch.ts";
import type { KeyRoute } from "./key-route.ts";
import type { OpenBao } from "./vault.ts";

export type EgressOptions = {
  readonly dataDir: string;
  readonly toolsDir: string;
  readonly vault: OpenBao;
  readonly onUse: (use: EgressUse) => void;
};

/** The control socket to a machine's agentd. `configured` says whether agentd got the rules before the socket closed. */
type Control = {
  readonly machine: Machine;
  readonly ws: WebSocket;
  readonly configured: Promise<boolean>;
};

const why = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

const bytes = (frame: RawData) => {
  if (Buffer.isBuffer(frame)) {
    return frame;
  }

  return Array.isArray(frame) ? Buffer.concat(frame) : Buffer.from(frame);
};

function parse(frame: RawData): FromEgress | undefined {
  try {
    const message: unknown = JSON.parse(bytes(frame).toString("utf-8"));

    return fromEgressCheck.check(message) ? message : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A random secret of the host's, kept in DATA_DIR/egress: `proxy-password`, which agentd's proxy takes requests with,
 * kept so the commands a host started before it restarted can still use the proxy; and `host-token`, with which the
 * host's own requests (an app's, see app-fetch.ts) name their app to the addon.
 */
function keptSecret(dir: string, name: string) {
  const file = path.join(dir, name);
  const kept = existsSync(file) ? readFileSync(file, "utf-8").trim() : "";

  if (/^[0-9a-f]{64}$/.test(kept)) {
    return kept;
  }

  const made = randomBytes(32).toString("hex");

  writeFileSync(file, made, { mode: 0o600 });

  return made;
}

/**
 * A command's environment for the machine's proxy, its proxy variables (such as http://127.0.0.1:7071) given the
 * proxy password, which clients send on every CONNECT.
 */
const withPassword = (
  env: Readonly<Record<string, string>>,
  password: string
) =>
  Object.fromEntries(
    Object.entries(env).map(([name, value]) => [
      name,
      /^https?_proxy$/i.test(name)
        ? value.replace("://", `://imp:${password}@`)
        : value,
    ])
  );

/** A program's proxy variables for mitmproxy, started if it is not, and the CA it signs with as git reads it. */
async function programEnv(proxy: MitmProxy) {
  const address = `http://127.0.0.1:${(await proxy.running()).port}`;

  return {
    HTTPS_PROXY: address,
    https_proxy: address,
    GIT_SSL_CAINFO: proxy.caFile,
  };
}

/** A tunnel agentd asked for: a stream socket to it, piped into mitmproxy. */
async function openStream(proxy: MitmProxy, socket: Endpoint, id: string) {
  const { port } = await proxy.running();

  const ws = new WebSocket(`${socket.url}&stream=${encodeURIComponent(id)}`, {
    headers: { ...socket.headers },
  });

  const stream = createWebSocketStream(ws);
  const upstream = connect(port, "127.0.0.1");

  stream.on("error", () => {
    upstream.destroy();
  });
  upstream.on("error", () => {
    stream.destroy();
  });
  stream.pipe(upstream).pipe(stream);
}

export function openEgress(options: EgressOptions) {
  const dir = path.join(options.dataDir, "egress");

  const proxy = mitmProxy({
    dir,
    toolsDir: options.toolsDir,
    vault: options.vault,
    onUse: options.onUse,
  });

  // mitmProxy made the folder.
  const password = keptSecret(dir, "proxy-password");
  const hostToken = keptSecret(dir, "host-token");
  const passwordHash = createHash("sha256").update(password).digest("hex");

  /** The control socket to the current machine's agentd. */
  let control: Control | undefined;

  const config = () =>
    JSON.stringify({
      t: "config",
      hosts: proxy.hosts(),
      ca: proxy.caCertificate(),
      passwordHash,
    } satisfies ToEgress);

  /** Opens the control socket to `machine`'s agentd, replacing one to another machine, and sends it the rules. */
  const connectTo = async (machine: Machine) => {
    const { socket } = await machine.egress();

    await proxy.running();
    const ws = new WebSocket(socket.url, { headers: { ...socket.headers } });
    const configured = Promise.withResolvers<boolean>();
    const current: Control = { machine, ws, configured: configured.promise };

    control?.ws.close();
    control = current;
    ws.on("open", () => {
      ws.send(config());
    });
    ws.on("message", (data) => {
      const message = parse(data);

      if (message?.t === "configured") {
        configured.resolve(true);
      } else if (message?.t === "open" && message.id) {
        openStream(proxy, socket, message.id).catch((cause: unknown) => {
          console.error(`egress stream: ${why(cause)}`);
        });
      }
    });
    ws.on("error", (error) => {
      console.error(`egress control: ${error.message}`);
    });
    ws.on("close", () => {
      if (control === current) {
        control = undefined;
      }

      configured.resolve(false);
    });

    return current;
  };

  /**
   * The control socket to `machine` is open and agentd has the current rules, so a command started now has its
   * requests to a secret's hosts reach the host. Waits at most 20 seconds.
   */
  const configure = async (machine: Machine) => {
    const current =
      control?.machine === machine && control.ws.readyState <= WebSocket.OPEN
        ? control
        : await connectTo(machine);

    await Promise.race([current.configured, sleep(20_000)]);
  };

  /** mitmproxy, started if it is not, for a request the host sends itself: an app's (app-fetch.ts). */
  const viaProxy = async () => ({
    port: (await proxy.running()).port,
    ca: proxy.caCertificate(),
    token: hostToken,
  });

  return {
    /** New rules: the addon reads them at once, and the machine connected now learns its hosts. */
    setRules: (next: EgressRules) => {
      proxy.setRules(next);

      if (control?.ws.readyState === WebSocket.OPEN) {
        control.ws.send(config());
      }
    },
    /** A command's proxy variables on `machine`, given the proxy password, with the control socket to it open. */
    commandEnv: async (machine: Machine) => {
      const [{ env }] = await Promise.all([
        machine.egress(),
        configure(machine),
      ]);

      return withPassword(env, password);
    },
    /** Sends one of the host's own requests through mitmproxy, which puts the keys its rules name on it. */
    send: async (request: AppRequest) =>
      await sendAppRequest(request, viaProxy),
    /** mitmproxy, started if it is not, for a program the host runs itself, such as the backup's git. */
    programEnv: async () => await programEnv(proxy),
    /** The agent moved to another machine: drop the control socket; the next command opens one there. */
    disconnect: () => {
      control?.ws.close();
      control = undefined;
    },
    close: () => {
      control?.ws.close();
      proxy.close();
    },
  } satisfies KeyRoute;
}
