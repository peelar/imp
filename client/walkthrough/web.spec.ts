// The walkthrough in a browser (scripts/walkthrough.sh, `pnpm walkthrough`): Imp as a person meets it on the web,
// each screen photographed at every size, for whoever changed the app to look at before handing it over. These steps
// are there to reach the screens, and assert only what a person must find on them.
//
// A new screen, dialog or step a person goes through gets its shots here, in the test of the flow that reaches it.
import type { Page } from "@playwright/test";
import { expect, type Host, id, onboard, say, SIZES, test } from "./fixtures.ts";

test.use({ viewport: SIZES.wide });

/** Makes a call to the host's API, as the shell does. */
const call = async (host: Host, name: string, ...args: unknown[]) =>
  await fetch(`${host.url}/api/call/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(args),
  });

/** Signs the host in to ChatGPT and installs `apps`, through its API, as the onboarding would. */
async function ready(host: Host, ...apps: string[]) {
  await call(host, "accountSignIn");
  for (const app of apps) {
    // oxlint-disable-next-line no-await-in-loop -- the apps go in one after another, as the person adds them.
    await call(host, "appsInstall", app);
  }
}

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
  secrets: { status: "ready", error: "", secrets: [], requests: [], uses: [], services: [] },
  backup: { git: false, status: "off", repo: "", error: "", versions: 0, synced: false },
  connections: [],
  mcpServers: [],
  tricks: [],
  routines: [],
  notices: [],
  flags: [],
  assistants: [],
  introduceApps: false,
  version: "cloud",
  edition: "cloud",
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
  memory: { name: "Knowledge graph", location: "Your Imp, in Imp's cloud", entries: [] },
});

/** Answers the account stream as Imp's cloud does, and lets the rest reach the host. */
async function asCloud(page: Page, status: string) {
  await page.route("**/api/live/account?*", async (route) => {
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream" },
      body: `data: ${JSON.stringify(cloudAccount(status))}\n\n`,
    });
  });
}

test("Imp's cloud: home, and the imp's computer in the Computer tab", async ({ page, host, shots }) => {
  await ready(host);
  await asCloud(page, "ready");
  await page.goto(host.url);
  await expect(id(page, "home")).toBeVisible({ timeout: 15_000 });
  await shots("cloud-computer-1-home", ["wide", "phone"]);
  await id(page, "tab-computer").click();
  await expect(id(page, "computer-frame")).toBeVisible();
  await shots("cloud-computer-2-ready", ["wide", "mac"]);
});

test("Imp's cloud: the imp's computer rests once it has used the day's time", async ({ page, host, shots }) => {
  await ready(host);
  await asCloud(page, "resting");
  await page.goto(`${host.url}/computer`);
  await expect(id(page, "computer-waiting-title")).toHaveText("Your imp's computer is resting.", { timeout: 15_000 });
  await shots("cloud-computer-3-resting");
});

test("onboarding: sign in, the first app's step, and Build it", async ({ page, host, shots }) => {
  await page.goto(host.url);
  await expect(id(page, "signin")).toBeVisible({ timeout: 15_000 });
  await shots("onboarding-1-signin", ["wide", "phone"]);
  await id(page, "signin").click();
  await expect(id(page, "signin-open")).toBeVisible();
  await shots("onboarding-2-allow", ["wide", "phone"]);
  await expect(id(page, "first-app")).toBeVisible({ timeout: 10_000 });
  await shots("onboarding-3-first-app");
  await id(page, "first-app-build").click();
  // Build it installs nothing: the onboarding gives way to the chat, where the imp builds a new app.
  await expect(id(page, "onboarding")).toHaveCount(0, { timeout: 15_000 });
  await expect(page).toHaveURL(`${host.url}/`);
  await expect(id(page, "busy")).toHaveCount(0, { timeout: 15_000 });
  await shots("onboarding-4-after-build");
});

test("onboarding: Skip opens Imp's GitHub app", async ({ page, host, shots }) => {
  await onboard(page, host);
  await expect(id(page, "app-frame")).toBeVisible();
  await shots("onboarding-5-after-skip");
});

test("GitHub connects from the app's page and from Settings, each showing its code", async ({ page, host, shots }) => {
  await ready(host, "github");
  await page.goto(`${host.url}/github`);
  await id(page, "app-github-connect").click();
  await expect(id(page, "app-github-code")).toHaveText("TEST-5678");
  await shots("github-1-app-code", ["wide", "phone"]);
  await id(page, "app-github-cancel").click();
  await expect(id(page, "app-github-connect")).toBeVisible();
  await id(page, "tab-settings").click();
  await id(page, "settings-pane-connections").click();
  await id(page, "github-connect").click();
  await expect(id(page, "github-code")).toHaveText("TEST-5678");
  await shots("github-2-settings-code", ["wide"]);
  await expect(id(page, "github-login")).toBeVisible({ timeout: 10_000 });
  await shots("github-3-connected", ["wide"]);
  await id(page, "backup-turn-on").click();
  await expect(id(page, "backup-confirm-repo")).toBeVisible();
  await shots("github-4-backup-confirm", ["wide", "phone"]);
  await id(page, "backup-visibility-public").click();
  await expect(id(page, "backup-visibility-note")).toContainText("Anyone");
  await shots("github-5-backup-public", ["wide"]);
  await id(page, "backup-visibility-private").click();
  await id(page, "backup-confirm-create").click();
  await expect(id(page, "backup-state")).toHaveText("Up to date", { timeout: 15_000 });
  await shots("github-6-backup-on", ["wide"]);
});

test("managing an app: its bar, Manage, and the app directory", async ({ page, host, shots }) => {
  await ready(host, "github", "todos");
  await call(host, "todosAdd", "Pack camera");
  await page.goto(`${host.url}/todos`);
  await expect(id(page, "app-bar")).toBeVisible({ timeout: 15_000 });
  await expect(page.frameLocator("[data-testid=app-frame]").getByText("Pack camera")).toBeVisible({ timeout: 15_000 });
  await shots("apps-1-todos");
  await id(page, "directory-entry").click();
  await expect(id(page, "directory")).toBeVisible();
  await shots("apps-3-directory");
  await id(page, "tab-todos").click();
  await id(page, "app-manage").click();
  await expect(id(page, "manage")).toBeVisible();
  await shots("apps-2-manage", ["wide", "phone"]);
});

test("the places: home, a chat, its threads, tricks and the computer", async ({ page, host, shots }) => {
  await ready(host, "github");
  await page.goto(host.url);
  await expect(id(page, "home")).toBeVisible({ timeout: 15_000 });
  await shots("places-1-home");
  await id(page, "chat-new").click();
  await say(page, "What can you do?");
  await shots("places-2-chat");
  // Something to repeat on a schedule, and work handed to two rows of GitHub, are threads in the sidebar.
  await say(page, "Please save routine: Morning pull requests | 0 8 * * 1-5 | Check my pull requests");
  await say(
    page,
    "Check both, hand to rows: github | 41=Fix the login redirect, 52=Review the pricing page | reply: Nothing blocks it."
  );
  await expect(id(page, "thread-ready-1")).toBeVisible({ timeout: 30_000 });
  await expect(id(page, "threads")).toBeVisible();
  await shots("places-2-threads", ["wide", "mac"]);
  await id(page, "thread-0").click();
  await expect(id(page, "busy")).toHaveCount(0, { timeout: 15_000 });
  await shots("places-2-thread-open", ["wide"]);
  await id(page, "repeat-0").click();
  await expect(id(page, "routine-bar")).toBeVisible();
  await shots("places-3-routine", ["wide", "phone"]);
  await id(page, "tricks-entry").click();
  await expect(id(page, "tricks")).toBeVisible();
  await shots("places-4-tricks");
  await id(page, "tab-computer").click();
  await expect(id(page, "computer-page")).toBeVisible();
  await shots("places-5-computer", ["wide", "phone"]);
});

test("settings, each section", async ({ page, host, shots }) => {
  await ready(host, "github");
  await page.goto(`${host.url}/settings`);
  const sections = ["general", "computer", "memory", "secrets", "connections", "assistants", "experimental"];

  for (const [i, section] of sections.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- one section at a time, as a person opens them.
    await id(page, `settings-pane-${section}`).click();
    // oxlint-disable-next-line no-await-in-loop -- as above.
    await expect(id(page, `settings-pane-${section}`)).toHaveAttribute("aria-pressed", "true");
    // oxlint-disable-next-line no-await-in-loop -- as above.
    await shots(`settings-${i + 1}-${section}`, section === "general" || section === "connections" ? ["wide", "phone"] : ["wide"]);
  }
});

test("the imp builds an app, previews it and the person saves it", async ({ page, host, shots }) => {
  test.setTimeout(180_000);
  await page.goto(host.url);
  await id(page, "signin").click();
  // The scripted model builds from these words what a real one builds from the person's.
  await id(page, "first-app-ask").fill("app code: notes");
  await id(page, "first-app-build").click();
  await expect(id(page, "busy")).toHaveCount(0, { timeout: 20_000 });
  await shots("build-1-after-build-it");
  await say(page, "preview app: notes");
  // The preview opens the new app, with the chat it was built in beside it.
  await expect(page).toHaveURL(/\/notes$/, { timeout: 60_000 });
  await expect(id(page, "preview-save")).toBeVisible();
  await expect(page.frameLocator("[data-testid=app-frame]").locator("body")).not.toBeEmpty();
  await shots("build-2-preview");
  await id(page, "preview-save").click();
  await expect(id(page, "undo-save")).toBeVisible({ timeout: 30_000 });
  await shots("build-3-saved");
  await id(page, "app-manage").click();
  await expect(id(page, "manage")).toBeVisible();
  await shots("build-4-manage", ["wide"]);
  await page.keyboard.press("Escape");
  await id(page, "undo-save").click();
  await expect(id(page, "undo-confirm")).toBeVisible();
  await shots("build-5-undo", ["wide"]);
});

test("the keyboard: ⌘ held shows each control's keys, and the chords press them", async ({ page, host, shots }) => {
  await ready(host, "github", "todos");
  // The chords are the app's where no browser takes them first: an installed web app, as here, or the Mac app.
  await page.emulateMedia({ media: "screen" });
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
  await page.goto(host.url);
  await expect(id(page, "home")).toBeVisible({ timeout: 15_000 });
  await page.keyboard.down("Meta");
  await expect(id(page, "keys-Meta+,")).toBeVisible();
  await shots("keys-1-held", ["wide"]);
  await page.keyboard.up("Meta");
  await page.keyboard.press("Meta+2");
  await expect(page).toHaveURL(/\/todos$/);
  await page.keyboard.press("Meta+,");
  await expect(page).toHaveURL(/\/settings$/);
  await page.keyboard.press("Meta+l");
  await expect(id(page, "side-composer")).toBeFocused();
});
