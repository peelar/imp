// What every walkthrough test stands on: the real host (host/scripts/test-host.ts) with its scripted model, its
// self-approving ChatGPT and GitHub sign-ins and the local computer, started empty for each test on ports of its own,
// and `shots`, which photographs the page at the sizes a person meets it: a wide window (1280x800), the Mac app's
// smallest comfortable window (900x700) and a phone (390x844). The shots land in walkthrough/shots/, which
// scripts/walkthrough.sh empties first and lists last.
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
export type Host = {
  readonly url: string;
  readonly data: string;
  readonly log: () => string;
};

let ports = 8800;

/** Answers once the host says it listens; throws when it stops first. */
async function listening(child: ChildProcess) {
  await new Promise<void>((resolve, reject) => {
    // Keep reading after the host listens: the machine runtime shares this pipe and stops when nobody reads it.
    child.stdout?.on("data", (chunk: Buffer) => {
      if (chunk.toString("utf-8").includes("host on http://")) {
        resolve();
      }
    });
    child.once("exit", () => {
      reject(new Error("The test host stopped before it answered."));
    });
  });
}

/** Starts a test host, with the feature flags in `flags` turned on as the owner would in Settings. */
export async function startHost(
  flags: readonly string[] = []
): Promise<{ host: Host; stop: () => void }> {
  ports += 2;

  const port = ports;
  const data = mkdtempSync(path.join(tmpdir(), "imp-walkthrough-"));

  // Otherwise the test host chooses its own flags (host/scripts/test-host.ts): the app directory on.
  if (flags.length > 0) {
    writeFileSync(
      path.join(data, "flags.json"),
      JSON.stringify({
        "app-directory": true,
        ...Object.fromEntries(flags.map((flag) => [flag, true])),
      })
    );
  }

  let log = "";

  const child = spawn(
    process.execPath,
    [path.join(ROOT, "host", "scripts", "test-host.ts")],
    {
      cwd: path.join(ROOT, "host"),
      env: {
        ...process.env,
        PORT: String(port),
        TEST_API_PORT: String(port + 1),
        TEST_DATA_DIR: data,
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  child.stdout?.on("data", (chunk: Buffer) => {
    log += chunk.toString();
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    log += chunk.toString();
  });

  const url = `http://127.0.0.1:${port}`;

  await listening(child);

  return {
    host: { url, data, log: () => log },
    stop: () => {
      child.kill();
      rmSync(data, { recursive: true, force: true });
    },
  };
}

/**
 * Lets the page finish what it is drawing: its fonts, and every animation and transition that ends. One the page
 * cancels (a transition that a re-render replaces) is over too, though its `finished` rejects.
 */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(
      document
        .getAnimations()
        .flatMap((motion) =>
          motion.effect?.getComputedTiming().endTime === Infinity
            ? []
            : [motion.finished]
        )
    );
  });
}

/**
 * What the page reports as broken from now on: an error it didn't catch, or one it logged, such as a script or frame
 * its content security policy refused. The computer's screen is the host's own page, framed, and the test host's
 * computer has no screen to connect to, so what that page and its scripts (/computer/…) log is left out.
 */
export function faultsOf(page: Page) {
  const seen: string[] = [];

  page.on("pageerror", (error) => {
    seen.push(`uncaught: ${error.message}`);
  });
  page.on("console", (message) => {
    const at = message.location().url;

    if (message.type() === "error" && !at.includes("/computer/")) {
      seen.push(`logged: ${message.text()} (${at})`);
    }
  });

  return seen;
}

export const test = base.extend<{
  /** The feature flags the test's host starts with on (`test.use({ flags: [...] })`). */
  flags: readonly string[];
  host: Host;
  shots: (name: string, sizes?: readonly Size[]) => Promise<void>;
}>({
  // The page goes first, so it closes before the host it talks to stops. Every walk fails on what the page reported
  // as broken (`faultsOf`).
  flags: [[], { option: true }],
  host: async ({ page, flags }, provide) => {
    const { host, stop } = await startHost(flags);
    const seen = faultsOf(page);

    try {
      await provide(host);
    } finally {
      stop();
    }

    expect(seen, "the page reported errors").toEqual([]);
  },
  // Photographs the page at each size, then goes back to the first.
  shots: async ({ page }, provide) => {
    mkdirSync(SHOTS, { recursive: true });
    await provide(async (name, sizes = ["wide", "mac", "phone"]) => {
      const before = page.viewportSize();

      for (const size of sizes) {
        // oxlint-disable-next-line no-await-in-loop -- one size at a time: the page lays itself out again for each.
        await page.setViewportSize(SIZES[size]);
        // oxlint-disable-next-line no-await-in-loop -- as above.
        await settle(page);
        // oxlint-disable-next-line no-await-in-loop -- as above.
        await page.screenshot({
          path: path.join(SHOTS, `${name}-${size}.png`),
        });
      }

      if (before) {
        await page.setViewportSize(before);
      }
    });
  },
});

export { expect } from "@playwright/test";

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
  await expect(id(page, `${prefix}transcript`)).toContainText(
    words.slice(0, 20),
    { timeout: 15_000 }
  );
  await expect(id(page, prefix === "" ? "busy" : "side-busy")).toHaveCount(0, {
    timeout: 30_000,
  });
}
