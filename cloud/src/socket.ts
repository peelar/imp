// WebSockets from a person's Imp to agentd on their computer (host/machine/agentd.ts), which a Worker opens with fetch:
// a pipe pi-env's Connection runs its daemon over, and a relay between the browser and a socket of the computer's,
// such as its screen.
import type { DaemonPipe } from "@earendil-works/pi-env";
import type { Endpoint } from "../../host/src/machine/machine.ts";

/** Opens one of agentd's WebSockets, with the headers E2B's proxy needs. `args` are added to its query. */
async function open(endpoint: Endpoint, query: Record<string, string> = {}) {
  const url = new URL(endpoint.url.replace(/^ws/, "http"));

  for (const [name, value] of Object.entries(query)) {
    url.searchParams.set(name, value);
  }

  const response = await fetch(url, {
    headers: { ...endpoint.headers, upgrade: "websocket" },
  });

  const socket = response.webSocket;

  if (!socket) {
    throw new Error(
      `The computer did not take the connection (HTTP ${response.status}).`
    );
  }

  // Binary frames as bytes: the standard's default is a Blob, which can't be read synchronously or sent on.
  socket.binaryType = "arraybuffer";
  socket.accept();

  return socket;
}

/** A message as it came: bytes, with `binaryType` "arraybuffer", or text. */
const payload = (event: MessageEvent): ArrayBuffer | string =>
  event.data instanceof ArrayBuffer ? event.data : String(event.data);

/** A message's bytes. */
const bytes = (event: MessageEvent) => {
  const data = payload(event);

  return data instanceof ArrayBuffer
    ? new Uint8Array(data)
    : new TextEncoder().encode(data);
};

const closeQuietly = (socket: WebSocket) => {
  try {
    socket.close();
  } catch {
    // Closed already.
  }
};

/**
 * A pi-env daemon on the computer, started with `args`, as the pipe pi-env's Connection takes: agentd's `/pi-env`
 * sends stdout in frames that start with 1 and stderr in frames that start with 2, and takes stdin as it is.
 */
export async function daemonPipe(
  endpoint: Endpoint,
  args: readonly string[]
): Promise<DaemonPipe> {
  const socket = await open(endpoint, { args: JSON.stringify(args) });
  const decoder = new TextDecoder();

  return {
    write: (data) => {
      socket.send(data);
    },
    close: () => {
      closeQuietly(socket);
    },
    onStdout: (listener) => {
      socket.addEventListener("message", (event) => {
        const frame = bytes(event);

        if (frame[0] === 1) {
          listener(frame.subarray(1));
        }
      });
    },
    onStderr: (listener) => {
      socket.addEventListener("message", (event) => {
        const frame = bytes(event);

        if (frame[0] === 2) {
          listener(decoder.decode(frame.subarray(1)));
        }
      });
    },
    onClose: (listener) => {
      socket.addEventListener("close", listener);
      socket.addEventListener("error", listener);
    },
  };
}

/**
 * The browser's WebSocket, carried both ways to one of the computer's: the response a Worker answers the browser's
 * upgrade with. `active` hears whenever a message passes, so the Imp can keep the computer awake while it is watched.
 */
export async function relay(
  endpoint: Endpoint,
  active: () => void
): Promise<Response> {
  const far = await open(endpoint);
  const { 0: browser, 1: near } = new WebSocketPair();

  near.binaryType = "arraybuffer";
  near.accept();

  near.addEventListener("message", (event) => {
    active();
    far.send(payload(event));
  });
  far.addEventListener("message", (event) => {
    active();
    near.send(payload(event));
  });

  for (const [from, to] of [
    [near, far],
    [far, near],
  ] as const) {
    from.addEventListener("close", () => {
      closeQuietly(to);
    });
    from.addEventListener("error", () => {
      closeQuietly(to);
    });
  }

  return new Response(null, { status: 101, webSocket: browser });
}
