// Writes cloud/src/shipped.json: the apps Imp ships (client/apps), as Imp's cloud runs them. A Worker can't read the
// repository's files or strip TypeScript's types, so the apps are read here, as a self-hosted host reads them, and kept
// in the Worker's code. cloud/test/apps.test.ts fails when the file falls behind client/apps.
//
//   node cloud/scripts/shipped.ts
import { writeFileSync } from "node:fs";
import path from "node:path";
import { readApps } from "../../host/src/apps/apps.ts";

const root = path.join(import.meta.dirname, "..", "..");

/** The apps in client/apps now. */
export const shippedApps = () => readApps(path.join(root, "client", "apps"));

if (import.meta.main) {
  writeFileSync(
    path.join(root, "cloud", "src", "shipped.json"),
    `${JSON.stringify(shippedApps(), null, 2)}\n`
  );
}
