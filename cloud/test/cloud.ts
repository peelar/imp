// The cloud Worker in Miniflare (workerd, as Cloudflare runs it), with D1 and the Imp objects kept in memory, for the
// cloud's tests to drive: each test file that imports this starts its own. Google can't be signed in to here, so
// `signedIn` makes sessions in D1 as Better Auth would after Google's callback, and presents them as the Mac app does,
// in an Authorization header. A stand-in model answers an API key, and `outside` answers for GitHub and OpenAI.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import { builtinModules } from "node:module";
import path from "node:path";
import { after, before } from "node:test";
import {
  arr,
  compile,
  int,
  obj,
  opt,
  str,
  unknown as unknownValue,
} from "@earendil-works/pi-schema";
import { build } from "esbuild";
import { createFetchMock, Miniflare } from "miniflare";
import { COMPATIBILITY_DATE, COMPATIBILITY_FLAGS } from "../compatibility.ts";
import { compiledWasm, wasmModule } from "./wasm.ts";

const root = path.join(import.meta.dirname, "..");
export const URL_ = "https://imp.example.test";

/** What Better Auth signs its cookies with here. */
const SECRET = "a-test-secret-that-is-long-enough-for-better-auth";

/** Where a Node server listens on TCP. */
export const listening = compile(obj({ port: int() }, { open: true }));

let mf: Miniflare;

/** The Worker under test, once `before` has started it. */
export const worker = () => mf;

/** Whose computer the owner switched off. */
export const STOPPED = "switched.off@example.com";

/** What the Worker fetches from outside, where a test answers for GitHub or OpenAI. */
export const outside = createFetchMock();

/**
 * What the fake model was asked, each request's body. It answers with REPLY, streamed in two parts; asked to remember
 * (REMEMBER) it calls the remember tool first, and asked to reflect on a run it finds nothing to keep.
 */
export const asked: string[] = [];
export const REPLY = "Hello from your own model.";
export const REMEMBER = "Remember that I like green tea";

/** Asked this followed by a command, the model runs the command with the bash tool, and answers with what it printed. */
export const RUN = "Run on your computer: ";

/** A tool call in a streamed reply. */
type ToolCallDelta = {
  readonly index: number;
  readonly id: string;
  readonly type: "function";
  readonly function: { readonly name: string; readonly arguments: string };
};

/** A part of a streamed reply. */
type Delta = {
  readonly role?: string;
  readonly content?: string;
  readonly tool_calls?: readonly ToolCallDelta[];
};

/** A tool call of the model's. */
const toolCall = (
  name: string,
  args: Readonly<Record<string, string>>
): readonly Delta[] => [
  {
    role: "assistant",
    tool_calls: [
      {
        index: 0,
        id: "call-1",
        type: "function",
        function: { name, arguments: JSON.stringify(args) },
      },
    ],
  },
];

/** The request's messages, as far as the model reads them. */
const messagesOf = compile(
  obj(
    {
      messages: arr(
        obj({ role: str(), content: opt(unknownValue()) }, { open: true })
      ),
    },
    { open: true }
  )
);

/**
 * What the model does for a person who asked it to run a command (RUN): runs it with the bash tool, then answers with
 * what the tool said. Undefined for any other request.
 */
function runAnswer(body: string): readonly Delta[] | undefined {
  const checked = messagesOf.validate(JSON.parse(body));
  const last = checked.ok ? checked.value.messages.at(-1) : undefined;
  const asked = JSON.stringify(last?.content ?? "");
  const [, command] = new RegExp(`${RUN}(.*?)"`).exec(asked) ?? [];

  if (last?.role === "tool") {
    return [{ role: "assistant", content: `Computer: ${asked}` }];
  }

  return last?.role === "user" && command !== undefined
    ? toolCall("bash", { command })
    : undefined;
}

/** What the model says to a request: a tool call, or words. */
function answerTo(body: string): readonly Delta[] {
  const ran = body.includes(RUN) ? runAnswer(body) : undefined;

  if (ran) {
    return ran;
  }

  if (body.includes("long-term memory of Imp")) {
    return [
      { role: "assistant", content: '{"remember":[],"relate":[],"forget":[]}' },
    ];
  }

  if (body.includes(REMEMBER) && !body.includes('"role":"tool"')) {
    const args = { about: "user", facts: ["Likes green tea"] };

    return [
      {
        role: "assistant",
        tool_calls: [
          {
            index: 0,
            id: "call-1",
            type: "function",
            function: { name: "remember", arguments: JSON.stringify(args) },
          },
        ],
      },
    ];
  }

  return [
    { role: "assistant", content: REPLY.slice(0, 6) },
    { content: REPLY.slice(6) },
  ];
}

/** An API that speaks OpenAI's Chat Completions, as the person's key reaches it. */
export const model = http.createServer((req, res) => {
  let body = "";

  req.on("data", (chunk: Buffer) => {
    body += chunk.toString();
  });
  req.on("end", () => {
    if (req.url?.endsWith("/models")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "m" }] }));

      return;
    }

    asked.push(body);
    res.writeHead(200, { "content-type": "text/event-stream" });

    const chunk = (delta: Delta, finish: string | null = null) =>
      `data: ${JSON.stringify({ id: "r", object: "chat.completion.chunk", created: 1, model: "m", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;

    const parts = answerTo(body);

    for (const part of parts) {
      res.write(chunk(part));
    }

    res.write(chunk({}, parts[0]?.tool_calls ? "tool_calls" : "stop"));
    res.end("data: [DONE]\n\n");
  });
});

before(async () => {
  await new Promise<void>((resolve) => {
    model.listen(0, "127.0.0.1", resolve);
  });

  const bundle = await build({
    entryPoints: [path.join(root, "src", "worker.ts")],
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2024",
    conditions: ["workerd", "worker", "browser"],
    mainFields: ["module", "main"],
    // Node's modules, also by their bare names, as the reference memory server imports them: workerd has them.
    external: ["cloudflare:workers", "node:*", ...builtinModules],
    // esbuild's WebAssembly, a compiled module of its own, as Alchemy uploads it (src/esbuild.ts).
    plugins: [compiledWasm],
    write: false,
    logLevel: "silent",
  });

  // The repository's Mac installer is this checkout's, and OpenAI is the tests' stand-in (chatgptAnswers); every
  // other request goes out as it is.
  outside.enableNetConnect();
  outside
    .get("https://raw.githubusercontent.com")
    .intercept({ path: "/peelar/imp/main/scripts/install-mac.sh" })
    .reply(
      200,
      readFileSync(path.join(root, "..", "scripts", "install-mac.sh"), "utf-8")
    );

  mf = new Miniflare({
    // Listed, not scanned: Better Auth's bundle has an import() Miniflare can't follow, which workerd never runs.
    modules: [
      {
        type: "ESModule",
        path: "worker.mjs",
        contents: bundle.outputFiles[0]?.text ?? "",
      },
      wasmModule(),
    ],
    compatibilityDate: COMPATIBILITY_DATE,
    compatibilityFlags: COMPATIBILITY_FLAGS,
    d1Databases: { DB: "auth" },
    durableObjects: { IMP: { className: "Imp", useSQLite: true } },
    workerLoaders: { LOADER: {} },
    // The shell's web build, and the computer's files in it when cloud/scripts/computer.ts put them there.
    assets: {
      directory: path.join(root, "..", "client", "dist"),
      binding: "ASSETS",
      // The Worker runs first, as alchemy.run.ts deploys it (runWorkerFirst).
      routerConfig: {
        has_user_worker: true,
        invoke_user_worker_ahead_of_assets: true,
      },
    },
    fetchMock: outside,
    bindings: {
      GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "test-secret",
      IMP_CLOUD_URL: URL_,
      INVITED_EMAILS: "ada@example.com, grace@example.com",
      BETTER_AUTH_SECRET: SECRET,
      // A real key runs the computer tests on E2B (test/computer.test.ts); without one, every Imp still has a computer
      // to refuse.
      E2B_API_KEY: process.env.E2B_API_KEY ?? "e2b_none",
      MACHINE_SECRET: "a-test-machine-secret",
      SECRETS_KEY: "a-test-secrets-key",
      COMPUTER_DAILY_MINUTES: "1",
      COMPUTER_STOPPED_EMAILS: STOPPED,
    },
  });

  const db = await mf.getD1Database("DB");
  const migrations = path.join(root, "migrations");

  // In order, in one batch, as a deploy applies them.
  const statements = readdirSync(migrations)
    .toSorted()
    .flatMap((file) =>
      readFileSync(path.join(migrations, file), "utf-8")
        .split(";")
        .map((part) => part.replaceAll(/^--.*$/gm, "").trim())
        .filter(Boolean)
    );

  await db.batch(statements.map((statement) => db.prepare(statement)));
});

after(async () => {
  await mf.dispose();
  model.close();
});

/** A person Better Auth would have created after Google's callback, signed in with a session token. */
export async function signedIn(id: string, email: string) {
  const db = await mf.getD1Database("DB");
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 86_400_000).toISOString();
  const token = `token-${id}`;

  await db
    .prepare(
      'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)'
    )
    .bind(id, id, email, now, now)
    .run();
  await db
    .prepare(
      'INSERT INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(`session-${id}`, later, token, now, now, id)
    .run();

  return { authorization: `Bearer ${token}` };
}

/**
 * The cookie a browser keeps once Google's callback signs it in: the session's token, signed with the secret, under the
 * name Better Auth gives it on an https address.
 */
export async function sessionCookie(id: string) {
  const token = `token-${id}`;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(token)
  );

  const signed = `${token}.${btoa(String.fromCodePoint(...new Uint8Array(signature)))}`;

  return `__Secure-better-auth.session_token=${encodeURIComponent(signed)}`;
}

export const get = async (
  pathname: string,
  headers: Record<string, string> = {}
) => await mf.dispatchFetch(`${URL_}${pathname}`, { headers });

export const call = async (
  name: string,
  args: readonly unknown[],
  headers: Record<string, string>
) => {
  const response = await mf.dispatchFetch(`${URL_}/api/call/${name}`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(args),
  });

  return await response.json();
};

/** The first answer a live stream sends that `wanted` takes, read as the shell reads it. */
export async function liveUntil(
  source: string,
  headers: Record<string, string>,
  wanted: (answer: string) => boolean
) {
  const response = await get(`/api/live/${source}`, headers);

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /text\/event-stream/
  );

  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let written = "";

  assert.ok(reader);

  try {
    for (;;) {
      const chunk: { readonly done: boolean; readonly value?: unknown } =
        // oxlint-disable-next-line no-await-in-loop -- a stream is read one chunk at a time
        await reader.read();

      const { value, done } = chunk;

      assert.ok(
        !done,
        `the ${source} stream ended before the answer: ${written}`
      );
      assert.ok(
        value instanceof Uint8Array,
        `the ${source} stream sent no bytes`
      );
      written += decoder.decode(value, { stream: true });

      const found = [...written.matchAll(/^data: (.*)$/gm)]
        .map((match) => match[1] ?? "")
        .find(wanted);

      if (found !== undefined) {
        return found;
      }
    }
  } finally {
    await reader.cancel();
  }
}

/** A POST of JSON, as the Mac app sends it: no cookie and no Origin. */
export const post = async (
  pathname: string,
  body: Readonly<Record<string, string>>,
  headers: Record<string, string> = {}
) =>
  await mf.dispatchFetch(`${URL_}${pathname}`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
