// The walkthrough's runner (scripts/walkthrough.sh): the web part in Chromium, and the Mac app's part in Electron,
// on macOS. Each test starts its own host (walkthrough/fixtures.ts), so they run one at a time.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "walkthrough",
  outputDir: "walkthrough/results",
  workers: 1,
  // A flow's budget, not a wait: each step waits for what it needs within its own bound, and the longest flow (the Mac
  // app's, which builds and saves an app) takes that many steps.
  timeout: 240_000,
  reporter: [["list"]],
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "web", testMatch: "web.spec.ts", use: { browserName: "chromium" } },
    { name: "mac", testMatch: "mac.spec.ts" },
  ],
});
