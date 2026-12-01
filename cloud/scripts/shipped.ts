// Writes cloud/src/shipped.json: the apps Imp ships (client/apps), as Imp's cloud runs them. A Worker can't read the
// repository's files, strip TypeScript's types or run esbuild, so the apps are read here, as a self-hosted host reads
// them, each with its screen built as the host builds it (host/src/studio/screens.ts), and kept in the Worker's code.
// cloud/test/apps.test.ts fails when the file falls behind client/apps.
//
//   node cloud/scripts/shipped.ts
import { writeFileSync } from "node:fs";
import path from "node:path";
import { readApps } from "../../host/src/apps/apps.ts";
import { build } from "esbuild-wasm";
import { buildScreen } from "../../host/src/studio/studio.ts";

const root = path.join(import.meta.dirname, "..", "..");

/** The apps in client/apps now, each with its screen's script. */
export const shippedApps = async () =>
  await Promise.all(
    readApps(path.join(root, "client", "apps")).map(async (app) => ({
      ...app,
      screen: await buildScreen(build, app.id, app.files["app.tsx"] ?? ""),
    }))
  );

if (import.meta.main) {
  writeFileSync(
    path.join(root, "cloud", "src", "shipped.json"),
    `${JSON.stringify(await shippedApps(), null, 2)}\n`
  );
}
