// The walkthrough in the Mac app (scripts/walkthrough.sh mac, `pnpm walkthrough mac`): the real Electron app, built by
// desktop/build.ts, against a test host, each shot the whole window with its own title bar and traffic lights, which
// no browser shows. The helper runs as under an agent: no microphone opens, and a meeting's transcript is a fixed one.
// It runs on macOS only, where the app and its helper are.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import {
  expect,
  faultsOf,
  id,
  ROOT,
  say,
  settle,
  SHOTS,
  startHost,
  test,
} from "./fixtures.ts";

test.skip(
  process.platform !== "darwin",
  "The Mac app's walkthrough runs on macOS."
);

/** Shoots the whole window as macOS draws it, its title bar and traffic lights included, with screencapture. */
const shot = async (app: ElectronApplication, page: Page, name: string) => {
  await settle(page);

  const bounds = await app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();

    window?.focus();

    return window?.getBounds();
  });

  if (!bounds) {
    throw new Error("The app has no window.");
  }

  execFileSync("screencapture", [
    "-x",
    "-o",
    `-R${bounds.x},${bounds.y},${bounds.width},${bounds.height}`,
    path.join(SHOTS, `mac-${name}.png`),
  ]);
};

/** The menu bar as macOS shows it: each menu by its title, with each command's name and keys. */
const menuBar = async (app: ElectronApplication) =>
  await app.evaluate(({ Menu }) =>
    (Menu.getApplicationMenu()?.items ?? []).map((menu) => ({
      title: menu.label,
      commands: (menu.submenu?.items ?? []).flatMap((item) =>
        item.type === "normal" && item.label !== ""
          ? [`${item.label} ${item.accelerator ?? ""}`.trim()]
          : []
      ),
    }))
  );

/** Chooses a command from the menu bar, as a person clicks it. */
const choose = async (
  app: ElectronApplication,
  title: string,
  name: string
) => {
  const found = await app.evaluate(
    ({ Menu }, asked) => {
      const command = Menu.getApplicationMenu()
        ?.items.find((menu) => menu.label === asked.title)
        ?.submenu?.items.find((item) => item.label === asked.name);

      command?.click();

      return command !== undefined;
    },
    { title, name }
  );

  expect(found, `${title} → ${name} in the menu bar`).toBe(true);
};

/** The menu bar has the commands on the screen, with their keys, and one chosen there presses its control. */
async function walkMenuBar(app: ElectronApplication, page: Page) {
  await expect
    .poll(async () => await menuBar(app))
    .toEqual(
      expect.arrayContaining([
        {
          title: "Imp",
          commands: expect.arrayContaining(["Settings Command+,"]),
        },
        {
          title: "File",
          commands: expect.arrayContaining(["New chat Command+N"]),
        },
        {
          title: "Go",
          commands: expect.arrayContaining(["GitHub Command+1"]),
        },
      ])
    );
  await choose(app, "Imp", "Settings");
  await expect(page).toHaveURL(/\/settings$/);
}

/** Resizes the app's window, as a person drags it. */
const resize = async (
  app: ElectronApplication,
  width: number,
  height: number
) => {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setSize(size.width, size.height);
    },
    { width, height }
  );
};

test("the Mac app: onboarding, its places, a meeting, and an app the imp changes", async () => {
  const { host, stop } = await startHost();
  const data = mkdtempSync(path.join(tmpdir(), "imp-mac-"));

  const app = await electron.launch({
    args: [path.join(ROOT, "client", "desktop", "out")],
    env: { ...process.env, IMP_HOST: host.url, IMP_AGENT: "1", IMP_DATA: data },
  });

  try {
    const page = await app.firstWindow();
    const seen = faultsOf(page);

    await resize(app, 1280, 800);
    await expect(id(page, "signin")).toBeVisible({ timeout: 20_000 });
    await shot(app, page, "onboarding-signin");
    await id(page, "signin").click();
    await expect(id(page, "first-app")).toBeVisible({ timeout: 15_000 });
    await shot(app, page, "onboarding-first-app");
    await id(page, "first-app-skip").click();
    await expect(id(page, "app-frame")).toBeVisible({ timeout: 20_000 });
    await shot(app, page, "github");

    // ⌘ held for a moment shows each control's keys.
    await page.keyboard.down("Meta");
    await expect(id(page, "keys-Meta+,")).toBeVisible();
    await shot(app, page, "github-keys");
    await page.keyboard.up("Meta");

    await walkMenuBar(app, page);

    await id(page, "home-entry").click();
    await expect(id(page, "home")).toBeVisible();
    await shot(app, page, "home");
    await id(page, "tab-settings").click();
    await id(page, "settings-pane-mac").click();
    await expect(id(page, "mac-empty")).toBeVisible();
    await shot(app, page, "settings-your-mac");

    // A meeting, recorded and handed to the imp in a thread of its own.
    await id(page, "meeting-start").click();
    await expect(id(page, "meeting-bar")).toBeVisible();
    await shot(app, page, "meeting-recording");
    await resize(app, 900, 700);
    await shot(app, page, "meeting-recording-small");
    await resize(app, 1280, 800);
    await id(page, "meeting-stop").click();
    await expect(id(page, "meeting-bar")).toHaveCount(0, { timeout: 15_000 });
    await expect(id(page, "transcript")).toContainText("release notes", {
      timeout: 15_000,
    });
    await expect(id(page, "busy")).toHaveCount(0, { timeout: 30_000 });
    await shot(app, page, "meeting-thread");

    // The imp changes GitHub's heading: a preview, then Save, Undo's question and Manage.
    await id(page, "tab-github").click();

    const ask = async (words: string) => {
      await say(page, words, "side-");
    };

    await ask("app code: github");
    await ask(
      "run: perl -pi -e s/Nothing.needs.you/All_caught_up/ apps/github/app.tsx"
    );
    await ask("preview app: github");
    await expect(id(page, "preview-save")).toBeVisible({ timeout: 60_000 });
    await expect(
      page.frameLocator("[data-testid=app-frame]").getByText("All_caught_up")
    ).toBeVisible({ timeout: 20_000 });
    await shot(app, page, "github-preview");
    await id(page, "preview-save").click();
    await expect(id(page, "undo-save")).toBeVisible({ timeout: 30_000 });
    await shot(app, page, "github-saved");
    await id(page, "undo-save").click();
    await expect(id(page, "undo-confirm")).toBeVisible();
    await shot(app, page, "github-undo");
    await id(page, "undo-cancel").click();
    await id(page, "app-manage").click();
    await expect(id(page, "manage")).toBeVisible();
    await shot(app, page, "github-manage");
    await page.keyboard.press("Escape");

    // A new app, which the sidebar lists and opens.
    await ask("app code: notes");
    await ask("preview app: notes");
    await expect(id(page, "tab-notes")).toBeVisible({ timeout: 60_000 });
    await id(page, "tab-notes").click();
    await expect(id(page, "app-frame")).toBeVisible();
    await shot(app, page, "notes-preview");
    expect(seen, "the page reported errors").toEqual([]);
  } catch (cause) {
    writeFileSync(path.join(SHOTS, "mac-host.log"), host.log());
    throw cause;
  } finally {
    await app.close();
    stop();
    rmSync(data, { recursive: true, force: true });
  }
});
