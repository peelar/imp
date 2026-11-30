// What the cloud reaches its computer with: the host's machine context and pi-env, which must load in a Worker, pi-env's
// Connection over a pipe instead of a process (the patch in patches/, pnpm-workspace.yaml), and that pipe over a
// WebSocket from a Worker to agentd on a machine (src/socket.ts), here a local one.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { builtinModules } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import {
  Connection,
  type DaemonPipe,
  localDaemon,
  RemoteExecutionEnv,
} from "@earendil-works/pi-env";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { localProvider } from "../../host/src/machine/machine.ts";
import { COMPATIBILITY_DATE, COMPATIBILITY_FLAGS } from "../compatibility.ts";

const root = path.join(import.meta.dirname, "..");

/** A Worker of this module's source, as the cloud's is bundled, in Miniflare. */
async function worker(contents: string) {
  const bundle = await build({
    stdin: { contents, resolveDir: root, loader: "ts" },
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2024",
    conditions: ["workerd", "worker", "browser"],
    mainFields: ["module", "main"],
    external: ["cloudflare:workers", "node:*", ...builtinModules],
    write: false,
    logLevel: "silent",
  });

  return new Miniflare({
    modules: [
      {
        type: "ESModule",
        path: "worker.mjs",
        contents: bundle.outputFiles[0]?.text ?? "",
      },
    ],
    compatibilityDate: COMPATIBILITY_DATE,
    compatibilityFlags: COMPATIBILITY_FLAGS,
  });
}

test("the machine context and pi-env load in a Worker", async () => {
  const mf = await worker(`
    import * as machine from "../host/src/machine/machine.ts";
    import { Connection, RemoteExecutionEnv } from "@earendil-works/pi-env";
    export default {
      fetch: () => new Response([typeof machine.e2bProvider, typeof Connection, typeof RemoteExecutionEnv].join()),
    };`);

  try {
    const response = await mf.dispatchFetch("http://cloud.test/");

    assert.equal(await response.text(), "function,function,function");
  } finally {
    await mf.dispose();
  }
});

test("pi-env's Connection runs over a pipe it is given", async () => {
  // A daemon on this computer stands in for the machine's, its stdin and stdout the pipe a WebSocket would be.
  const opened: (readonly string[])[] = [];

  const connection = new Connection({
    open: async (args) => {
      opened.push(args);

      const child = spawn(localDaemon(), [...args], { stdio: "pipe" });

      const pipe: DaemonPipe = {
        write: (data) => {
          child.stdin.write(data);
        },
        close: () => {
          child.kill();
        },
        onStdout: (listener) => {
          child.stdout.on("data", listener);
        },
        onStderr: (listener) => {
          child.stderr.setEncoding("utf-8").on("data", listener);
        },
        onClose: (listener) => {
          child.on("close", listener);
        },
      };

      return pipe;
    },
  });

  try {
    const env = new RemoteExecutionEnv({ connection, id: "pipe", cwd: root });
    let output = "";

    const result = await env.exec(
      "echo over-a-pipe",
      {
        onOutput: (text) => {
          output += text;
        },
      },
      BACKGROUND_CONTEXT
    );

    assert.ok(result.ok);
    assert.equal(output.trim(), "over-a-pipe");
    assert.equal(opened[0]?.[0], "serve");
  } finally {
    connection.close();
  }
});

test("a Worker runs a command on a machine through pi-env over agentd's WebSocket", async () => {
  const provider = localProvider({
    secret: "a-test-secret",
    dir: mkdtempSync(path.join(tmpdir(), "imp-cloud-machine-")),
  });

  const mf = await worker(`
    import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
    import { Connection, RemoteExecutionEnv } from "@earendil-works/pi-env";
    import { daemonPipe } from "./src/socket.ts";
    export default {
      async fetch(request) {
        const endpoint = await request.json();
        const connection = new Connection({ open: async (args) => await daemonPipe(endpoint, args) });
        let output = "";
        const result = await new RemoteExecutionEnv({ connection, id: "socket", cwd: "/" })
          .exec("echo over-a-socket", { onOutput: (text) => { output += text; } }, BACKGROUND_CONTEXT);
        connection.close();
        return new Response(result.ok ? output : JSON.stringify(result.error));
      },
    };`);

  try {
    const machine = await provider.ensure({
      key: "socket",
      image: await provider.prepareImage({
        setup: "",
        size: { cpus: 1, memoryMB: 1024 },
      }),
      idleSuspendMs: 60_000,
    });

    const response = await mf.dispatchFetch("http://cloud.test/", {
      method: "POST",
      body: JSON.stringify(await machine.daemonSocket()),
    });

    assert.equal((await response.text()).trim(), "over-a-socket");
  } finally {
    await mf.dispose();
    await provider.destroy("socket");
    provider.close();
  }
});
