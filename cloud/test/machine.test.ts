// What the cloud reaches its computer with: the host's machine context and pi-env, which must load in a Worker, and
// pi-env's Connection over a pipe instead of a process (the patch in patches/, pnpm-workspace.yaml).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { builtinModules } from "node:module";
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
import { COMPATIBILITY_DATE, COMPATIBILITY_FLAGS } from "../compatibility.ts";

const root = path.join(import.meta.dirname, "..");

test("the machine context and pi-env load in a Worker", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import * as machine from "../host/src/machine/machine.ts";
        import { Connection, RemoteExecutionEnv } from "@earendil-works/pi-env";
        export default {
          fetch: () => new Response([typeof machine.e2bProvider, typeof Connection, typeof RemoteExecutionEnv].join()),
        };`,
      resolveDir: root,
      loader: "ts",
    },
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

  const mf = new Miniflare({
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
