// Putting a key on a request where no mitmproxy runs (Imp's cloud): the rules decide where it goes, and the answer never
// carries it back.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { sendWithKeys } from "../src/secrets/secrets.ts";

const KEY = "ghp_real_value_123";
const REFRESH = "refresh_real_456";

/** What the server got, newest last. */
const seen: { authorization: string; body: string }[] = [];

/** Echoes what it got: the request's headers and body, with the key in its own answer too. */
const echo = createServer((req, res) => {
  let body = "";

  req.on("data", (chunk: Buffer) => {
    body += chunk.toString();
  });
  req.on("end", () => {
    seen.push({ authorization: req.headers.authorization ?? "", body });
    res.setHeader("x-echo-auth", req.headers.authorization ?? "");
    res.end(JSON.stringify({ headers: req.headers, body }));
  });
});

let base = "";

const isPipe = (address: ReturnType<typeof echo.address>): address is string =>
  typeof address === "string";

before(async () => {
  await new Promise<void>((resolve) => {
    echo.listen(0, "127.0.0.1", resolve);
  });
  const address = echo.address();

  assert.ok(address !== null && !isPipe(address), "no port");
  base = `http://127.0.0.1:${String(address.port)}`;
});

after(() => {
  echo.close();
});

const rules = {
  hosts: {
    "127.0.0.1": [
      { secret: "github", header: "Authorization", prefix: "Bearer " },
      { secret: "mcp-linear", header: "", prefix: "", onlyFor: "mcp:linear" },
    ],
  },
  standIns: {
    github: "imp-secret-github",
    "mcp-linear": "imp-secret-mcp-linear",
  },
};

const values = new Map([
  ["github", KEY],
  ["mcp-linear", REFRESH],
]);

const request = (app: string, body = "") => ({
  app,
  url: `${base}/notifications`,
  method: "POST",
  headers: { authorization: "token imp-secret-github", "x-imp-app": "spoof" },
  body,
  secret: app,
  address: "",
});

test("an app's key goes in its header, the answer is scrubbed, and the use is recorded", async () => {
  const uses: unknown[] = [];

  const answer = await sendWithKeys(request("github"), {
    rules,
    value: async (name) => values.get(name) ?? "",
    onUse: (use) => {
      uses.push(use);
    },
  });

  assert.equal(answer.status, 200);
  assert.equal(seen.at(-1)?.authorization, `Bearer ${KEY}`);
  // The answer names only the stand-in.
  assert.ok(!answer.body.includes(KEY));
  assert.match(answer.body, /"authorization":"Bearer imp-secret-github"/);
  assert.equal(answer.headers["x-echo-auth"], "Bearer imp-secret-github");
  // The app can't set Imp's own headers.
  assert.ok(!answer.body.includes("spoof"));
  assert.deepEqual(uses, [
    {
      secret: "github",
      method: "POST",
      host: "127.0.0.1",
      path: "/notifications",
      status: 200,
      error: "",
      app: "github",
    },
  ]);
});

test("a connection's key goes only on that connection's requests, and only where its stand-in is", async () => {
  const sent = async (app: string, body: string) =>
    await sendWithKeys(request(app, body), {
      rules,
      value: async (name) => values.get(name) ?? "",
      onUse: () => {
        // Not under test here.
      },
    });

  const own = await sent("mcp:linear", "refresh_token=imp-secret-mcp-linear");

  // The server got the refresh token in the body; the answer carries its stand-in.
  assert.equal(seen.at(-1)?.body, `refresh_token=${REFRESH}`);
  assert.match(own.body, /refresh_token=imp-secret-mcp-linear/);
  assert.ok(!own.body.includes(REFRESH));

  // An app naming the same stand-in gets nothing put in it.
  await sent("notes", "refresh_token=imp-secret-mcp-linear");
  assert.equal(seen.at(-1)?.body, "refresh_token=imp-secret-mcp-linear");
});

test("a key that can't be read answers 502 and sends nothing", async () => {
  const answer = await sendWithKeys(request("github"), {
    rules,
    value: async () => {
      throw new Error("sealed");
    },
    onUse: () => {
      // Not under test here.
    },
  });

  const before = seen.length;

  assert.equal(answer.status, 502);
  assert.equal(seen.length, before);
  assert.match(answer.body, /could not read the secret github: sealed/);
});
