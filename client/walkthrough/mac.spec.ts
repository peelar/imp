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

/** The window the walk lays the app out in, in the page's pixels: a wide window, with the sidebar and the chat. */
const WINDOW = { width: 1280, height: 800 };

/**
 * Opens the Mac app, with the scale its window is laid out at. On a screen too small for WINDOW, such as CI's 1024×768
 * virtual Mac, the walk zooms the page out (see resize) so it sees the same wide layout everywhere; its shots are then
 * that much smaller, and macOS's traffic lights, which don't zoom, sit a little over the page's top corner. IMP_WALK_SCREEN (`<width>x<height>`) stands in for the screen's work area, to try that on a large
 * one.
 */
async function launch(env: Readonly<Record<string, string>>) {
  const app = await electron.launch({
    args: [path.join(ROOT, "client", "desktop", "out")],
    env: Object.fromEntries(
      Object.entries({ ...process.env, ...env }).flatMap(([name, value]) =>
        value === undefined ? [] : [[name, value]]
      )
    ),
  });

  const [width = 0, height = 0] = (process.env.IMP_WALK_SCREEN ?? "")
    .split("x")
    .map(Number);

  const area =
    width > 0
      ? { width, height }
      : await app.evaluate(
          ({ screen }) => screen.getPrimaryDisplay().workAreaSize
        );

  const scale = Math.min(
    1,
    Math.floor(
      Math.min(area.width / WINDOW.width, area.height / WINDOW.height) * 20
    ) / 20
  );

  return { app, scale };
}

/** Shoots the main window as macOS draws it, its title bar and traffic lights included, with screencapture. */
const shot = async (app: ElectronApplication, page: Page, name: string) => {
  await settle(page);

  // Pick the main Imp window (not a hidden Quick-Ask panel) by its URL; screencapture shoots it whole.
  const source = await app.evaluate(({ BrowserWindow }) => {
    const main =
      BrowserWindow.getAllWindows().find(
        (win) => !win.webContents.getURL().endsWith("/quick-ask")
      ) ?? BrowserWindow.getAllWindows()[0];

    main?.focus();

    return main?.getMediaSourceId() ?? "";
  });

  const [, windowId = ""] = source.split(":");

  if (!/^\d+$/.test(windowId)) {
    throw new Error("The app has no window.");
  }

  execFileSync("screencapture", [
    "-x",
    "-o",
    `-l${windowId}`,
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
          commands: expect.arrayContaining([
            "Check for Updates…",
            "Settings Command+,",
          ]),
        },
        {
          title: "File",
          commands: expect.arrayContaining([
            "New chat Command+N",
            "Quick Ask… Option+Space",
          ]),
        },
        {
          title: "View",
          commands: expect.arrayContaining(["Focus Message Command+L"]),
        },
        {
          title: "Go",
          commands: expect.arrayContaining([
            "Back Command+[",
            "Forward Command+]",
            "GitHub Command+1",
          ]),
        },
      ])
    );
  await choose(app, "Imp", "Settings");
  await expect(page).toHaveURL(/\/settings$/);
}

/** Opens the floating Quick-Ask panel from Settings → Your Mac, verifies filtering, shoots it, and closes it. */
async function walkQuickAsk(app: ElectronApplication, page: Page) {
  const popup = app.waitForEvent("window");

  await id(page, "mac-open-quick-ask").click();

  const quickAsk = await popup;

  await expect(id(quickAsk, "quick-ask-input")).toBeVisible({
    timeout: 10_000,
  });
  await expect(id(quickAsk, "quick-ask-item-github")).toBeVisible({
    timeout: 10_000,
  });
  await quickAsk.screenshot({
    path: path.join(SHOTS, "mac-quick-ask.png"),
  });
  await quickAsk.keyboard.press("Escape");
}

/**
 * Resizes the app's window to a size in the page's pixels, as a person drags it. At a scale below 1 the window is that
 * much smaller and the page zoomed out to match, so the page still has the pixels asked for.
 */
const resize = async (
  app: ElectronApplication,
  scale: number,
  { width, height }: Readonly<{ width: number; height: number }>
) => {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      const main =
        BrowserWindow.getAllWindows().find(
          (win) => !win.webContents.getURL().endsWith("/quick-ask")
        ) ?? BrowserWindow.getAllWindows()[0];

      main?.webContents.setZoomFactor(size.scale);
      main?.setSize(size.width, size.height);
    },
    {
      width: Math.round(width * scale),
      height: Math.round(height * scale),
      scale,
    }
  );
};

test("the Mac app: onboarding, its places, a meeting, and an app the imp changes", async () => {
  const { host, stop } = await startHost();
  const data = mkdtempSync(path.join(tmpdir(), "imp-mac-"));

  const { app, scale } = await launch({
    IMP_HOST: host.url,
    IMP_AGENT: "1",
    IMP_DATA: data,
  });

  try {
    const page = await app.firstWindow();
    const seen = faultsOf(page);

    await resize(app, scale, WINDOW);
    await expect(id(page, "signin")).toBeVisible({ timeout: 20_000 });
    await shot(app, page, "onboarding-signin");
    await id(page, "signin").click();
    await expect(id(page, "first-app")).toBeVisible({ timeout: 15_000 });
    await shot(app, page, "onboarding-first-app");
    await id(page, "first-app-skip").click();
    await expect(id(page, "app-frame")).toBeVisible({ timeout: 20_000 });
    await expect(id(page, "app-popout")).toBeVisible();
    await expect(id(page, "side-capture")).toBeVisible();
    await expect(page).toHaveTitle("GitHub — Imp");
    await shot(app, page, "github");

    // ⌘ held for a moment shows each control's keys.
    await page.keyboard.down("Meta");
    await expect(id(page, "keys-Meta+,")).toBeVisible();
    await shot(app, page, "github-keys");
    await page.keyboard.up("Meta");

    await walkMenuBar(app, page);
    await expect(page).toHaveTitle("Settings — Imp");

    await id(page, "home-entry").click();
    await expect(id(page, "home")).toBeVisible();
    await expect(id(page, "capture")).toBeVisible();
    await shot(app, page, "home");
    await id(page, "tab-settings").click();
    await id(page, "settings-pane-mac").click();
    await expect(id(page, "mac-empty")).toBeVisible();
    await expect(id(page, "mac-open-at-login")).toBeVisible();
    await expect(id(page, "mac-open-quick-ask")).toBeVisible();
    await shot(app, page, "settings-your-mac");
    // Transcription: the model picked for the Mac's language, ready (the helper downloads nothing under an agent).
    await id(page, "speech-apple").scrollIntoViewIfNeeded();
    await expect(page.getByText("In use")).toHaveCount(1);
    await shot(app, page, "settings-transcription");
    await walkQuickAsk(app, page);

    // A meeting, recorded and handed to the imp in a thread of its own.
    await id(page, "meeting-start").click();
    await expect(id(page, "meeting-bar")).toBeVisible();
    await expect(id(page, "meeting-elapsed")).toBeVisible();
    await shot(app, page, "meeting-recording");
    await resize(app, scale, { width: 900, height: 700 });
    await shot(app, page, "meeting-recording-small");
    await resize(app, scale, WINDOW);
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
