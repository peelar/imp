// Writes cloud/src/shipped.json and cloud/src/guide.json: the apps Imp ships (client/apps), as Imp's cloud runs them,
// and what the imp reads when it builds an app (host/src/studio/guide, sdk/). A Worker can't read the repository's
// files, so they are read here, as a self-hosted host reads them, each app with its screen built as the host builds it
// (host/src/studio/screens.ts), and kept in the Worker's code. cloud/test/apps.test.ts fails when either file falls
// behind.
//
//   node cloud/scripts/shipped.ts
import { writeFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild-wasm";
import { readApps } from "../../host/src/apps/apps.ts";
import { buildScreen, guideOnDisk } from "../../host/src/studio/studio.ts";

const root = path.join(import.meta.dirname, "..", "..");

/** The apps in client/apps now, each with its screen's script. */
export const shippedApps = async () =>
  await Promise.all(
    readApps(path.join(root, "client", "apps")).map(async (app) => ({
      ...app,
      screen: await buildScreen(build, app.id, app.files["app.tsx"] ?? ""),
    }))
  );

/** The studio's guide, the SDK, the app kit and a new app's starter, as this checkout has them. */
export const studioGuide = guideOnDisk;

const written = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

if (import.meta.main) {
  writeFileSync(
    path.join(root, "cloud", "src", "shipped.json"),
    written(await shippedApps())
  );
  writeFileSync(
    path.join(root, "cloud", "src", "guide.json"),
    written(studioGuide())
  );
}
