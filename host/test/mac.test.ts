// The person's Mac, as the Mac app reaches it: the app reports the folders the person shared (`macFolders`), the imp's
// Mac tools send requests the app reads on the account stream, and the app answers each one (`macAnswer`). The host
// refuses a path outside the shared folders before it asks the Mac.
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, before, test } from "node:test";
import { compile, obj, str } from "@earendil-works/pi-schema";
import type { Json } from "../../sdk/app.ts";
import {
  call,
  dataDir,
  done,
  isRow,
  refused,
  type Row,
  rows,
  startTestHost,
  stopTestHost,
  toolRow,
  until,
} from "./harness.ts";

before(async () => {
  await startTestHost();
  assert.deepEqual(await call("accountSignIn", []), done);
  await until("account", (answer) =>
    isRow(answer) && answer.status === "signedIn" ? answer : undefined
  );
});

after(async () => {
  await stopTestHost();
  rmSync(dataDir, { recursive: true, force: true });
});

const DOWNLOADS = { name: "Downloads", path: "/Users/person/Downloads" };

/** The Mac's part of the account answer, once `accept` takes it. */
const macWhen = (accept: (mac: Row) => boolean) => (answer: Json) => {
  const mac = isRow(answer) && isRow(answer.mac) ? answer.mac : undefined;

  return mac && accept(mac) ? mac : undefined;
};

/** A request as the Mac app reads it on the account stream. */
const sent = compile(
  obj({ id: str(), op: str(), path: str(), to: str(), text: str() })
);

/** The one request waiting for the Mac, once the imp sent it. */
const waiting = async () => {
  const mac = await until(
    "account",
    macWhen((m) => rows(m.requests).length === 1)
  );

  const [request] = rows(mac.requests);

  assert.ok(sent.check(request));

  return request;
};

test("the Mac app reports the folders the person shared, and the account shows them", async () => {
  await until(
    "account",
    macWhen((m) => rows(m.folders).length === 0)
  );

  assert.deepEqual(
    await call("macFolders", [[{ name: "Up", path: "/Users/person/../x" }]]),
    refused("/Users/person/../x is not a folder Imp can use.")
  );
  assert.deepEqual(await call("macFolders", [[DOWNLOADS]]), done);

  const mac = await until(
    "account",
    macWhen((m) => rows(m.folders).length === 1)
  );

  assert.deepEqual(mac.folders, [DOWNLOADS]);
});

test("the imp is refused a path outside the shared folders, and the Mac is never asked", async () => {
  const row = await toolRow("Please do on mac: list | /Users/person/Documents");

  assert.match(
    JSON.stringify(row.text),
    /is not in a folder the person shared with you/
  );

  const mac = await until(
    "account",
    macWhen(() => true)
  );

  assert.deepEqual(mac.requests, []);
});

test("the imp lists a shared folder, and reads what the Mac answers", async () => {
  const listed = toolRow(`Please do on mac: list | ${DOWNLOADS.path}`);
  const request = await waiting();

  assert.equal(request.op, "list");
  assert.equal(request.path, DOWNLOADS.path);
  assert.deepEqual(
    await call("macAnswer", [
      request.id,
      {
        ok: true,
        error: "",
        value: {
          entries: [
            { name: "Invoices", kind: "folder", size: 0, modified: "" },
            {
              name: "Screenshot 1.png",
              kind: "file",
              size: 2048,
              modified: "2026-11-30 09:12",
            },
          ],
        },
      },
    ]),
    done
  );

  const row = await listed;

  assert.match(JSON.stringify(row.text), /- Invoices\//);
  assert.match(
    JSON.stringify(row.text),
    /- Screenshot 1\.png \(2 KB, modified 2026-11-30 09:12\)/
  );
  // An answer to a request that no longer waits is refused.
  assert.deepEqual(
    await call("macAnswer", [request.id, { ok: true, error: "", value: null }]),
    refused("No request waits for that answer.")
  );
});

test("what the Mac refuses reaches the imp in the Mac's words", async () => {
  const moved = toolRow(
    `Please do on mac: move | ${DOWNLOADS.path}/a.png | ${DOWNLOADS.path}/b.png`
  );

  const request = await waiting();

  assert.equal(request.to, `${DOWNLOADS.path}/b.png`);
  assert.deepEqual(
    await call("macAnswer", [
      request.id,
      { ok: false, error: "b.png is already there.", value: null },
    ]),
    done
  );

  assert.match(JSON.stringify((await moved).text), /b\.png is already there\./);
});

test("the imp may not trash a shared folder itself", async () => {
  const row = await toolRow(`Please do on mac: trash | ${DOWNLOADS.path}`);

  assert.match(JSON.stringify(row.text), /is the shared folder itself/);
});
