// esbuild in Imp's cloud: esbuild-wasm's browser build on the WebAssembly module the Worker carries (alchemy.run.ts
// uploads an imported .wasm as a compiled module). The studio builds the apps' screens with it, as a self-hosted host
// does with Node's esbuild-wasm (host/src/studio/screens.ts), and strips server.ts's types, which Node's
// stripTypeScriptTypes does on a host and workerd lacks. It starts on first use, so an Imp that builds nothing never
// starts it.
import {
  build as esbuildBuild,
  initialize,
  transform,
} from "esbuild-wasm/esm/browser.js";
import wasmModule from "esbuild-wasm/esbuild.wasm";
import type { StripTypes } from "../../host/src/apps/apps.ts";
import type { Esbuild } from "../../host/src/studio/studio.ts";

let ready: Promise<void> | undefined;

/** esbuild, started: in the Worker's own thread, as a Worker can start no other. */
async function started() {
  ready ??= initialize({ wasmModule, worker: false });

  try {
    await ready;
  } catch (error) {
    // The next use tries again.
    ready = undefined;
    throw error;
  }
}

export const build: Esbuild = async (options) => {
  await started();

  return await esbuildBuild(options);
};

/** server.ts without its types. */
export const stripTypes: StripTypes = async (source) => {
  await started();

  return (await transform(source, { loader: "ts", target: "es2022" })).code;
};
