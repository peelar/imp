// Puts the imp's computer into the shell's web build (client/dist), where the Worker serves it from its assets
// (cloud/src/computer.ts): under machine/, the files agentd runs (host/src/machine/runtime.ts) under their digest and
// machine.json, which names them, the setup and the size; under computer/, the screen's page and noVNC, as a host serves
// them (host/src/computer/screen.ts). A Worker can't read the repository's files, strip TypeScript's types or build an E2B
// template, so this runs at deploy, after the shell's build, and makes sure the owner's E2B account has the template the
// setup bakes. The first deploy after machine/setup.sh changes builds it, which takes minutes.
//
//   E2B_API_KEY=… node cloud/scripts/computer.ts
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { screenPageFiles } from "../../host/src/computer/computer.ts";
import {
  e2bProvider,
  machineImage,
  machineRuntime,
} from "../../host/src/machine/machine.ts";

/** The one size Imp's cloud gives a computer: E2B's smallest that runs the desktop and Chrome well. */
export const SIZE = { cpus: 2, memoryMB: 4096 };

const root = path.join(import.meta.dirname, "..", "..");
const dist = path.join(root, "client", "dist");
const out = path.join(dist, "machine");

/** Writes `data` at `to`, making its folders. */
async function put(to: string, data: Buffer) {
  await mkdir(path.dirname(to), { recursive: true });
  await writeFile(to, data);
}

async function main() {
  const apiKey = process.env.E2B_API_KEY;

  if (!apiKey) {
    throw new Error(
      "E2B_API_KEY is missing: the cloud's computers run on the owner's E2B account (docs/cloud.md, under Production)."
    );
  }

  const image = await machineImage(SIZE);
  const runtime = await machineRuntime({ platform: "linux", arch: "x64" });

  // Building the template needs no machine secret: it signs no tokens.
  const template = await e2bProvider({ secret: "", apiKey }).prepareImage(
    image
  );

  await Promise.all([
    ...runtime.files.map(
      async (file) =>
        await put(path.join(out, runtime.digest, file.path), file.data)
    ),
    ...(await screenPageFiles()).map(
      async (file) => await put(path.join(dist, file.path), file.data)
    ),
  ]);

  const manifest = {
    setup: image.setup,
    size: SIZE,
    runtime: {
      digest: runtime.digest,
      files: runtime.files.map((file) => ({
        path: file.path,
        executable: file.executable === true,
      })),
    },
  };

  await writeFile(path.join(out, "machine.json"), JSON.stringify(manifest));
  console.log(`The cloud's computer: template ${template}, runtime ${runtime.digest}.`);
}

await main();
