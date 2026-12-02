// The walkthrough in a browser (scripts/walkthrough.sh, `pnpm walkthrough`): Imp as a person meets it on the web,
// each screen photographed at every size, for whoever changed the app to look at before handing it over. These steps
// are there to reach the screens, and assert only what a person must find on them.
//
// A new screen, dialog or step a person goes through gets its shots here, in the test of the flow that reaches it.
import {
  expect,
  type Host,
  id,
  onboard,
  say,
  SIZES,
  test,
} from "./fixtures.ts";
import { asCloud, asInstalledApp } from "./stand-ins.ts";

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

test("Imp's cloud: home, and the imp's computer in the Computer tab", async ({
  page,
  host,
  shots,
}) => {
  await ready(host);
  await asCloud(page, "ready");
  // Headless Chromium always denies notifications, so this page stands for a browser where the person allowed them.
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { value: "granted" });
  });
  await page.goto(host.url);
  await expect(id(page, "home")).toBeVisible({ timeout: 15_000 });
  await shots("cloud-computer-1-home", ["wide", "phone"]);
  await id(page, "tab-computer").click();
  await expect(id(page, "computer-frame")).toBeVisible();
  await shots("cloud-computer-2-ready", ["wide", "mac"]);

  // The web app's quiet way to the Mac app, at the sidebar's foot.
  await id(page, "get-mac-app").click();
  await expect(id(page, "get-mac-app-command")).toHaveText(
    `curl -fsSL ${host.url}/install-mac.sh | sh`
  );
  await shots("cloud-get-mac-app", ["wide"]);
  await id(page, "get-mac-app-close").click();
  await expect(id(page, "get-mac-app-dialog")).toBeHidden();

  // Settings names who is signed in to Imp, apart from the ChatGPT account, and asks before Log out.
  await id(page, "tab-settings").click();
  await expect(id(page, "notifications-switch")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  await id(page, "notifications-switch").click();
  await expect(id(page, "notifications-switch")).toHaveAttribute(
    "aria-checked",
    "false"
  );
  await expect(id(page, "imp-account-email")).toHaveText("ada@example.com");
  await shots("cloud-settings-general", ["wide", "phone"]);
  await id(page, "logout").click();
  await expect(id(page, "logout-confirm")).toBeVisible();
  await shots("cloud-settings-logout");
  await id(page, "logout-cancel").click();

  // The ChatGPT account has a tab of its own.
  await id(page, "settings-pane-providers").click();
  await expect(id(page, "signout")).toBeVisible();
  await shots("cloud-settings-providers");

  // Secrets: the cloud keeps them in the person's own Imp.
  await id(page, "settings-pane-secrets").click();
  await expect(id(page, "secrets-empty")).toBeVisible();
  await shots("cloud-settings-secrets");
});

test("Imp's cloud: the imp's computer rests once it has used the day's time", async ({
  page,
  host,
  shots,
}) => {
  await ready(host);
  await asCloud(page, "resting");
  await page.goto(`${host.url}/computer`);
  await expect(id(page, "computer-waiting-title")).toHaveText(
    "Your imp's computer is resting.",
    { timeout: 15_000 }
  );
  await shots("cloud-computer-3-resting");
});

test("onboarding: sign in, the first app's step, and Build it", async ({
  page,
  host,
  shots,
}) => {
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

test("onboarding: Skip opens Imp's GitHub app", async ({
  page,
  host,
  shots,
}) => {
  await onboard(page, host);
  await expect(id(page, "app-frame")).toBeVisible();
  await shots("onboarding-5-after-skip");
});

test("GitHub connects from the app's page and from Settings, each showing its code", async ({
  page,
  host,
  shots,
}) => {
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
  await expect(id(page, "backup-state")).toHaveText("Up to date", {
    timeout: 15_000,
  });
  await shots("github-6-backup-on", ["wide"]);
});

test("managing an app: its bar, Manage, and the app directory", async ({
  page,
  host,
  shots,
}) => {
  await ready(host, "github", "todos");
  await call(host, "todosAdd", "Pack camera");
  await page.goto(`${host.url}/todos`);
  await expect(id(page, "app-bar")).toBeVisible({ timeout: 15_000 });
  await expect(
    page.frameLocator("[data-testid=app-frame]").getByText("Pack camera")
  ).toBeVisible({ timeout: 15_000 });
  await shots("apps-1-todos");
  await id(page, "directory-entry").click();
  await expect(id(page, "directory")).toBeVisible();
  await shots("apps-3-directory");
  await id(page, "tab-todos").click();
  await id(page, "app-manage").click();
  await expect(id(page, "manage")).toBeVisible();
  await shots("apps-2-manage", ["wide", "phone"]);
});

test.describe("drafts of an app's data", () => {
  test.use({ flags: ["data-drafts"] });

  test("the imp drafts changes to an app's rows, and the person saves them row by row", async ({
    page,
    host,
    shots,
  }) => {
    await ready(host, "github", "todos");
    await call(host, "todosAdd", "Book train");
    await call(host, "todosAdd", "Call the vet");
    await page.goto(`${host.url}/todos`);
    await expect(id(page, "app-bar")).toBeVisible({ timeout: 15_000 });
    await say(
      page,
      "Tidy it, propose: todos | rename | {'id':'1','title':'Book the night train to Kraków'} | The trip is to Kraków, overnight.",
      "side-"
    );
    await say(
      page,
      "propose: todos | add | {'title':'Pack camera'} | From Friday's packing list.",
      "side-"
    );
    await say(
      page,
      "propose: todos | remove | {'id':'2'} | You called the vet on Monday.",
      "side-"
    );
    await expect(id(page, "data-draft-rows")).toContainText("Pack camera", {
      timeout: 15_000,
    });
    // Nothing the imp drafted is live yet: the app still shows the vet.
    await expect(
      page.frameLocator("[data-testid=app-frame]").getByText("Call the vet")
    ).toBeVisible();
    await shots("drafts-1-review");
    // The person renames the first todo while the draft waits, so Save leaves that row for them to look at again.
    await call(host, "todosRename", "1", "Book train, Tuesday");
    await id(page, "data-draft-save").click();
    await expect(id(page, "data-draft-since")).toBeVisible({ timeout: 15_000 });
    await expect(
      page.frameLocator("[data-testid=app-frame]").getByText("Pack camera")
    ).toBeVisible({ timeout: 15_000 });
    await shots("drafts-2-changed-since", ["wide", "phone"]);
    await id(page, "data-draft-save").click();
    await expect(id(page, "data-draft")).toHaveCount(0, { timeout: 15_000 });
    await expect(
      page
        .frameLocator("[data-testid=app-frame]")
        .getByText("Book the night train to Kraków")
    ).toBeVisible({ timeout: 15_000 });
    await shots("drafts-3-saved", ["wide"]);
  });
});

test("the places: home, a chat, its threads, tricks and the computer", async ({
  page,
  host,
  shots,
}) => {
  await ready(host, "github");
  await page.goto(host.url);
  await expect(id(page, "home")).toBeVisible({ timeout: 15_000 });
  await shots("places-1-home");
  await id(page, "chat-new").click();
  await say(page, "What can you do?");
  await shots("places-2-chat");
  // Something to repeat on a schedule, and work handed to two rows of GitHub, are threads in the sidebar.
  await say(
    page,
    "Please save routine: Morning pull requests | 0 8 * * 1-5 | Check my pull requests"
  );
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
  // A conversation opened from the sidebar on another page stays the one shown: the shell lands on a new chat only
  // when it opens, never when it moves between pages.
  await id(page, "conversation-0").click();
  await say(page, "And what did I ask first?");
  await expect(id(page, "transcript")).toContainText("What can you do?");
});

test("settings, each section", async ({ page, host, shots }) => {
  await ready(host, "github");
  await page.goto(`${host.url}/settings`);

  const sections = [
    "general",
    "providers",
    "computer",
    "memory",
    "secrets",
    "connections",
    "assistants",
    "experimental",
  ];

  for (const [i, section] of sections.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- one section at a time, as a person opens them.
    await id(page, `settings-pane-${section}`).click();
    // oxlint-disable-next-line no-await-in-loop -- as above.
    await expect(id(page, `settings-pane-${section}`)).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // oxlint-disable-next-line no-await-in-loop -- as above.
    await shots(
      `settings-${i + 1}-${section}`,
      section === "general" || section === "connections"
        ? ["wide", "phone"]
        : ["wide"]
    );
  }
});

test("the imp builds an app, previews it and the person saves it", async ({
  page,
  host,
  shots,
}) => {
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
  await expect(
    page.frameLocator("[data-testid=app-frame]").locator("body")
  ).not.toBeEmpty();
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

test("the imp builds an app from a recipe, and the person logs into it through its sheet", async ({
  page,
  host,
  shots,
}) => {
  await ready(host, "github", "todos");
  await page.goto(host.url);
  await expect(id(page, "home")).toBeVisible({ timeout: 15_000 });
  // As the guide asks of a new app: its code, the closest recipe copied over it, then a preview.
  await say(page, "app code: runs");
  await say(page, "run: cp apps/recipes/runs/* apps/runs/");
  await say(page, "preview app: runs");
  // The person opens the new app from the sidebar, as an app built after the first one.
  await page.goto(`${host.url}/runs`);
  await expect(id(page, "preview-save")).toBeVisible({ timeout: 30_000 });

  const frame = page.frameLocator("[data-testid=app-frame]");

  await expect(frame.getByTestId("runs-empty")).toBeVisible();
  await shots("recipe-1-empty");
  await frame.getByTestId("runs-add").click();
  await expect(frame.getByTestId("runs-sheet")).toBeVisible();
  await frame.getByLabel("Distance in km").fill("8.4");
  await frame.getByLabel("Time in minutes").fill("46");
  await shots("recipe-2-sheet");
  await frame.getByTestId("runs-save").click();
  await expect(frame.getByTestId("runs-week")).toContainText("8.4");
  await expect(frame.getByTestId("runs-table")).toContainText("8.4");
  await shots("recipe-3-logged");
  await frame.getByRole("button", { name: "Units and goal" }).click();
  await frame.getByText("Goal: 30 km a week").click();
  await expect(frame.getByTestId("runs-week")).toContainText("goal 30");
  await shots("recipe-4-goal", ["wide"]);
});

test("the keyboard: ⌘ held shows each control's keys, and the chords press them", async ({
  page,
  host,
  shots,
}) => {
  await ready(host, "github", "todos");
  // The chords are the app's where no browser takes them first: an installed web app, as here, or the Mac app.
  await page.emulateMedia({ media: "screen" });
  await asInstalledApp(page);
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
