// esbuild's WebAssembly in the tests' Workers: a compiled module of its own, as Alchemy uploads an imported .wasm
// (src/esbuild.ts).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Plugin } from "esbuild";

/** The module name the Worker imports esbuild's WebAssembly by. */
const WASM = "esbuild.wasm";

/** Leaves a .wasm import to the module `wasmModule` gives Miniflare. */
export const compiledWasm: Plugin = {
  name: "compiled-wasm",
  setup(worker) {
    worker.onResolve({ filter: /\.wasm$/ }, () => ({
      path: `./${WASM}`,
      external: true,
    }));
  },
};

/** The compiled module Miniflare loads beside the Worker's own. */
export const wasmModule = () => ({
  type: "CompiledWasm" as const,
  path: WASM,
  contents: readFileSync(
    createRequire(import.meta.url).resolve("esbuild-wasm/esbuild.wasm")
  ),
});
