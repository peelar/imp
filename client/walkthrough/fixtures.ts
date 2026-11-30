// What every walkthrough test stands on: the real host (host/scripts/test-host.ts) with its scripted model, its
// self-approving ChatGPT and GitHub sign-ins and the local computer, started empty for each test on ports of its own,
// and `shots`, which photographs the page at the sizes a person meets it: a wide window (1280x800), the Mac app's
// smallest comfortable window (900x700) and a phone (390x844). The shots land in walkthrough/shots/, which
// scripts/walkthrough.sh empties first and lists last.
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test as base, expect, type Page } from "@playwright/test";

export const ROOT = path.resolve(import.meta.dirname, "..", "..");
export const SHOTS = path.join(import.meta.dirname, "shots");

export const SIZES = {
  wide: { width: 1280, height: 800 },
  mac: { width: 900, height: 700 },
  phone: { width: 390, height: 844 },
} as const;

export type Size = keyof typeof SIZES;

/** A host for one test: its address, its data folder, and its log so far. */
export type Host = { readonly url: string; readonly data: string; readonly log: () => string };

let ports = 8800;

async function answering(url: string, child: ChildProcess) {
  const deadline = Date.now() + 60_000;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error("The test host stopped before it answered.");
    }

    // oxlint-disable-next-line no-await-in-loop -- the host is asked again once a moment has passed.
    const up = await fetch(url).then(
      (response) => response.ok,
      () => false
    );

    if (up) {
      return;
    }

    // oxlint-disable-next-line no-await-in-loop -- a pause between asks.
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`The test host did not answer at ${url} within a minute.`);
}

export async function startHost(): Promise<{ host: Host; stop: () => void }> {
  ports += 2;

  const port = ports;
  const data = mkdtempSync(path.join(tmpdir(), "imp-walkthrough-"));
  let log = "";
  const child = spawn(process.execPath, [path.join(ROOT, "host", "scripts", "test-host.ts")], {
    cwd: path.join(ROOT, "host"),
    env: { ...process.env, PORT: String(port), TEST_API_PORT: String(port + 1), TEST_DATA_DIR: data },
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout?.on("data", (chunk: Buffer) => {
    log += chunk.toString();
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    log += chunk.toString();
  });

  const url = `http://127.0.0.1:${port}`;

  await answering(`${url}/`, child);

  return {
    host: { url, data, log: () => log },
    stop: () => {
      child.kill();
      rmSync(data, { recursive: true, force: true });
    },
  };
}

/** Lets the page finish what it is drawing: fonts, a frame's screen, and a moment for motion to settle. */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(400);
}

export const test = base.extend<{ host: Host; shots: (name: string, sizes?: readonly Size[]) => Promise<void> }>({
  host: async ({}, use) => {
    const { host, stop } = await startHost();

    try {
      await use(host);
    } finally {
      stop();
    }
  },
  // Photographs the page at each size, then goes back to the first.
  shots: async ({ page }, use) => {
    mkdirSync(SHOTS, { recursive: true });
    await use(async (name, sizes = ["wide", "mac", "phone"]) => {
      const before = page.viewportSize();

      for (const size of sizes) {
        // oxlint-disable-next-line no-await-in-loop -- one size at a time: the page lays itself out again for each.
        await page.setViewportSize(SIZES[size]);
        // oxlint-disable-next-line no-await-in-loop -- as above.
        await settle(page);
        // oxlint-disable-next-line no-await-in-loop -- as above.
        await page.screenshot({ path: path.join(SHOTS, `${name}-${size}.png`) });
      }

      if (before) {
        await page.setViewportSize(before);
      }
    });
  },
});

export { expect };

/** The page's control by its test id. */
export const id = (page: Page, testId: string) => page.getByTestId(testId);

/** Signs in to ChatGPT (the test host approves it by itself) and skips to Imp's GitHub app. */
export async function onboard(page: Page, host: Host) {
  await page.goto(host.url);
  await id(page, "signin").click();
  await id(page, "first-app-skip").click();
  await expect(page).toHaveURL(/\/github$/, { timeout: 20_000 });
}

/** Sends a message from the chat's page, and waits for the imp to finish its turn. */
export async function say(page: Page, words: string, prefix = "") {
  await id(page, `${prefix}composer`).fill(words);
  await id(page, `${prefix}composer`).press("Enter");
  await expect(id(page, `${prefix}transcript`)).toContainText(words.slice(0, 20), { timeout: 15_000 });
  await expect(id(page, prefix === "" ? "busy" : "side-busy")).toHaveCount(0, { timeout: 30_000 });
}
