// The lint rules that hold for one folder only, probed in that folder (lint-policy.ts runs this after its own probes,
// which can be written anywhere). Each probe breaks one rule, and oxlint must report that rule for it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const MAIN = path.join("client", "desktop", "main");
const SRC = path.join("client", "src");
const RESTRICTED = "eslint(no-restricted-imports)";

const placedProbes = [
  {
    at: MAIN,
    rule: "imp-electron(web-preferences)",
    code: 'import { BrowserWindow } from "electron";\nexport const w = new BrowserWindow({ webPreferences: { sandbox: false, contextIsolation: true } });',
  },
  {
    at: MAIN,
    rule: "imp-electron(no-sync-ipc)",
    code: 'import { ipcRenderer } from "electron";\nexport const v: unknown = ipcRenderer.sendSync("imp");',
  },
  {
    at: MAIN,
    rule: "imp-electron(no-blocking-main)",
    code: 'import { readFileSync } from "node:fs";\nexport const text = readFileSync("/tmp/x", "utf-8");',
  },
  {
    at: MAIN,
    rule: "imp-electron(open-external)",
    code: 'import { shell } from "electron";\nexport const go = async (url: string) => { await shell.openExternal(url); };',
  },
  {
    at: MAIN,
    rule: "imp-electron(ipc-sender)",
    code: 'import { ipcMain } from "electron";\nipcMain.handle("imp", () => 1);',
  },
  {
    at: MAIN,
    rule: "imp-electron(preload-bridge)",
    code: 'import { contextBridge, ipcRenderer } from "electron";\ncontextBridge.exposeInMainWorld("imp", { ipc: ipcRenderer });',
  },
  {
    at: MAIN,
    rule: "imp-electron(guarded-navigation)",
    code: 'import { BrowserWindow } from "electron";\nexport const w = new BrowserWindow({ webPreferences: { sandbox: true, contextIsolation: true } });',
  },
  {
    at: path.join(SRC, "kit"),
    rule: RESTRICTED,
    code: 'export { live } from "../app/live.ts";',
  },
  {
    at: path.join(SRC, "app"),
    rule: RESTRICTED,
    code: 'export { Home } from "../features/home/home.tsx";',
  },
  {
    at: path.join(SRC, "features", "chat"),
    rule: RESTRICTED,
    code: 'export { Settings } from "../settings/settings.tsx";',
  },
];

/** Writes each probe in its folder, lints them, and fails when a rule says nothing. */
export function checkPlacedProbes() {
  const placedFiles = placedProbes.map((probe, index) => {
    const file = path.join(probe.at, `lint-policy-probe-${index}.ts`);

    writeFileSync(file, probe.code);

    return file;
  });

  try {
    const result = spawnSync(
      "pnpm",
      ["exec", "oxlint", "--type-aware", "--format", "unix", ...placedFiles],
      {
        encoding: "utf-8",
        timeout: 60_000,
      }
    );

    const reported = result.stdout.split("\n");

    for (const [index, probe] of placedProbes.entries()) {
      assert.ok(
        reported.some(
          (line) =>
            line.startsWith(`${placedFiles[index] ?? ""}:`) &&
            line.endsWith(`/${probe.rule}]`)
        ),
        `The rules for ${probe.at} did not reject ${probe.rule}`
      );
    }

    console.log(
      `The Mac app's rules and the renderer's layers reject all ${placedProbes.length} probes.`
    );
  } finally {
    for (const file of placedFiles) {
      rmSync(file, { force: true });
    }
  }
}
