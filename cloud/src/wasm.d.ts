// A .wasm import, which the Worker's bundler uploads as a compiled module (cloud/src/esbuild.ts).
declare module "*.wasm" {
  const compiled: WebAssembly.Module;
  export default compiled;
}
