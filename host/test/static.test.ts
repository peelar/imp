// The built web client as the host serves it, on a build laid out as client/scripts/build.ts writes one: index.html,
// the files named by their content under build/, and the assets.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { clientFile } from "../src/static.ts";

const dir = mkdtempSync(path.join(tmpdir(), "imp-static-"));

mkdirSync(path.join(dir, "assets"));

mkdirSync(path.join(dir, "build"));

writeFileSync(
  path.join(dir, "index.html"),
  "<html><head></head><body>shell</body></html>"
);

writeFileSync(path.join(dir, "build", "shell-CMsBqlxb.js"), "app");

writeFileSync(path.join(dir, "assets", "font.ttf"), "font");

const answer = (pathname: string) => {
  const file = clientFile({ dir, pathname });

  return file.found
    ? [file.status, file.headers["cache-control"], String(file.body)]
    : [404, file.error];
};

const SHELL = "<html><head></head><body>shell</body></html>";

test("every page is the shell, which draws its route; a missing file is a plain 404", () => {
  assert.deepEqual(answer("/"), [200, "no-cache", SHELL]);
  assert.deepEqual(answer("/todos"), [200, "no-cache", SHELL]);
  assert.deepEqual(answer("/settings/secrets"), [200, "no-cache", SHELL]);
  assert.deepEqual(answer("/favicon.ico"), [404, "not found"]);
  assert.deepEqual(answer("/../etc/passwd"), [404, "not found"]);
  assert.deepEqual(answer("/%E0%A4%A"), [404, "not found"]);
});

test("only the build's files named by their content are kept for good", () => {
  assert.deepEqual(answer("/build/shell-CMsBqlxb.js"), [
    200,
    "public, max-age=31536000, immutable",
    "app",
  ]);
  // A font the shell ships under its own name changes with the release.
  assert.deepEqual(answer("/assets/font.ttf"), [200, "no-cache", "font"]);
});

test("an app's frame, which has no origin, may load the build and the assets; the shell's page stays its own", () => {
  const allowed = (pathname: string) => {
    const file = clientFile({ dir, pathname });

    return file.found ? file.headers["access-control-allow-origin"] : "missing";
  };

  assert.equal(allowed("/assets/font.ttf"), "*");
  assert.equal(allowed("/build/shell-CMsBqlxb.js"), "*");
  assert.equal(allowed("/"), undefined);
  assert.equal(allowed("/todos"), undefined);
});

test("a host with no build says so", () => {
  const empty = mkdtempSync(path.join(tmpdir(), "imp-static-"));

  assert.deepEqual(clientFile({ dir: empty, pathname: "/" }), {
    found: false,
    error: "the web client is not built",
  });
});
