// The two states a walkthrough on a self-hosted test host can't reach for real, stood in for here and nowhere else:
// Imp's cloud with a computer ready or resting for the day (that takes the cloud's E2B account and a day's minutes;
// cloud/test runs the real Worker and its computer), and the web app installed to a Dock or home screen (headless
// Chromium never runs in standalone display mode). oxlint.config.ts allows landmines' no-test-doubles in this file
// alone, so a stand-in anywhere else still fails the lint.
import type { Page } from "@playwright/test";

/** The account Imp's cloud answers, with its computer `status`. */
const cloudAccount = (status: string) => ({
  status: "signedIn",
  code: "",
  url: "",
  error: "",
  email: "",
  plan: "",
  kind: "apiKey",
  baseUrl: "https://api.example.com/v1",
  model: "m",
  models: [],
  mac: { folders: [], requests: [] },
  secrets: {
    status: "ready",
    error: "",
    secrets: [],
    requests: [],
    uses: [],
    services: [],
  },
  backup: {
    git: false,
    status: "off",
    repo: "",
    error: "",
    versions: 0,
    synced: false,
  },
  connections: [],
  mcpServers: [],
  tricks: [],
  routines: [],
  notices: [],
  flags: [],
  assistants: [],
  drafts: [],
  introduceApps: false,
  version: "cloud",
  edition: "cloud",
  signedInAs: "ada@example.com",
  computer: {
    kind: "cloud",
    status,
    error: "",
    name: "Your imp's computer",
    size: "",
    device: "",
    containerAvailable: false,
    containerProblem: "",
    cloudAvailable: false,
    sizes: [],
    devices: [],
    tailnetError: "",
    setupPrompt: "",
  },
  memory: {
    name: "Knowledge graph",
    location: "Your Imp, in Imp's cloud",
    entries: [],
  },
});

/** Answers the account stream as Imp's cloud does, and lets the rest reach the host. */
export async function asCloud(page: Page, status: string) {
  await page.route("**/api/live/account?*", async (route) => {
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream" },
      body: `data: ${JSON.stringify(cloudAccount(status))}\n\n`,
    });
  });
}

/** Makes the page match `(display-mode: standalone)`, as the web app does once it is installed. */
export async function asInstalledApp(page: Page) {
  await page.addInitScript(() => {
    const real = globalThis.matchMedia.bind(globalThis);

    globalThis.matchMedia = (query: string) => {
      const list = real(query);

      if (query === "(display-mode: standalone)") {
        Object.defineProperty(list, "matches", { value: true });
      }

      return list;
    };
  });
}
