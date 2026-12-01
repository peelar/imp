// The host's HTTP API, as the client uses it: live streams, calls, sign-in, the Todos app and the agent operating it.
// The studio, the agent's preview of an app it wrote, has its own file (studio.test.ts). harness.ts starts the host
// these tests talk to. Run: pnpm test
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Json } from "../../sdk/app.ts";
import {
  base,
  call,
  dataDir,
  done,
  first,
  isRow,
  refused,
  repo,
  type Row,
  rows,
  said,
  screenOf,
  settledChat,
  startTestHost,
  stopTestHost,
  until,
  vaultReady,
} from "./harness.ts";

const todoTitles = (answer: Json) => rows(answer).map((todo) => todo.title);

/** The screen of an app as Imp ships it, from client/apps/<id>/app.tsx. */
const shippedScreen = (id: string) =>
  screenOf(
    readFileSync(path.join(repo, "client", "apps", id, "app.tsx"), "utf-8")
  );

/** The Todos app as the shell lists it. */
const todos = {
  id: "todos",
  name: "Todos",
  description: "A list of things to do. Your imp can read and change it.",
  symbol: "symbol:icon.todos",
  cover: "",
  draft: false,
  undo: "",
  // Todos reads nothing from outside and has no sync.
  reads: "",
  sync: "",
  needs: "",
  // The version of its screen the shell shows, which names the script it loads (/api/screen/todos).
  screen: shippedScreen("todos"),
};

/**
 * The account once it has this status: the sign-in's own fields, without the computer, the memory, the secrets and
 * the backup that ride on the same stream.
 */
const withStatus = (wanted: string) => (answer: Json) => {
  const {
    status,
    code,
    url,
    error,
    email,
    plan,
    kind,
    baseUrl,
    model,
    models,
  } = isRow(answer) ? answer : {};

  return status === wanted
    ? { status, code, url, error, email, plan, kind, baseUrl, model, models }
    : undefined;
};

/** What the imp remembers, once `accept` takes its entries; it rides on the account stream. */
const remembered = (accept: (entries: Row[]) => boolean) => (answer: Json) => {
  const memory = isRow(answer) ? answer.memory : undefined;
  const entries = isRow(memory) ? rows(memory.entries) : undefined;

  return entries && accept(entries) ? entries : undefined;
};

before(async () => {
  // The first sign-in cannot reach ChatGPT (scripts/test-host.ts).
  process.env.TEST_SIGNIN_UNREACHABLE = "1";
  await startTestHost();
  await vaultReady();
});

after(async () => {
  await stopTestHost();
  rmSync(dataDir, { recursive: true, force: true });
});

test("a source or mutation nobody owns is not found, and a call must be JSON", async () => {
  assert.equal((await fetch(`${base}/api/live/nothing`)).status, 404);
  assert.equal((await fetch(`${base}/api/other`)).status, 404);
  assert.deepEqual(await call("nothing", []), {
    status: 404,
    body: { error: "no mutation nothing" },
  });

  const form = await fetch(`${base}/api/call/chatStop`, {
    method: "POST",
    body: "a=1",
  });

  assert.equal(form.status, 415);
});

test("the host tells a web client the address it was reached at", async () => {
  const direct = await fetch(`${base}/assets/host.json`);
  assert.deepEqual(await direct.json(), { origin: base });

  const proxied = await fetch(`${base}/assets/host.json`, {
    headers: {
      "x-forwarded-proto": "https",
      "x-forwarded-host": "imp.tail.ts.net",
    },
  });

  assert.deepEqual(await proxied.json(), { origin: "https://imp.tail.ts.net" });
});

test("the shell lists the installed apps and the running version", async () => {
  // The onboarding installs GitHub, and the app directory Todos.
  assert.deepEqual(await call("appsInstall", ["github"]), done);
  assert.deepEqual(await call("appsInstall", ["todos"]), done);
  assert.deepEqual(await first("apps"), [
    {
      id: "github",
      name: "GitHub",
      description:
        "What needs you on GitHub: review requests, your pull requests, what's assigned to you and your notifications, with Done and Snooze. Your imp can read it and act on GitHub for you.",
      symbol: "symbol:icon.github",
      cover: "",
      draft: false,
      undo: "",
      // The bar says what it reads. Without GitHub connected it waits, which is no failure: its bar says nothing of
      // the sync, and its page offers to connect GitHub.
      reads:
        "Reads api.github.com with your github key, every 15 min, and when api.github.com/notifications changes.",
      sync: "",
      needs: "github",
      screen: shippedScreen("github"),
    },
    todos,
  ]);
  assert.deepEqual(await first("version"), { version: "dev" });
});

test("the computer's state rides on the account stream, and the screen's page has a stream of its own", async () => {
  const account = await first("account");

  assert.ok(isRow(account) && isRow(account.computer));
  assert.equal(account.computer.kind, "dev");
  assert.equal(account.computer.name, "This computer (development)");
  // A development host's computer is fixed: it looks for no container engine, and refuses to switch to one.
  assert.equal(account.computer.containerAvailable, false);
  assert.deepEqual(
    await call("computerUseContainer", []),
    refused("This host runs on a fixed development machine.")
  );

  // host/src/computer/screen.html, in a tab of its own, reads the computer's state from here.
  const computer = await first("computer");
  const page = await fetch(`${base}/computer/screen`);

  assert.ok(isRow(computer));
  assert.equal(computer.name, "This computer (development)");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /\/api\/live\/computer/);
});

test("a message is refused until a model account is signed in", async () => {
  await until("account", withStatus("signedOut"));
  assert.deepEqual(
    await call("chatSend", ["Hello", ""]),
    refused("Sign in first.")
  );
});

test("an API key the API refuses is not kept; one it takes runs the imp until the person signs out", async () => {
  const address = `http://127.0.0.1:${process.env.TEST_API_PORT}/v1`;

  assert.deepEqual(
    await call("accountUseKey", [address, "wrong-key", "fake-model"]),
    refused(`127.0.0.1:${process.env.TEST_API_PORT} refused this key.`)
  );
  assert.deepEqual(
    await call("accountUseKey", ["not an address", "test-key", "fake-model"]),
    refused("Enter the API's address, such as https://api.openai.com/v1.")
  );
  assert.deepEqual(
    await call("accountUseKey", [`${address}/`, "test-key", "fake-model"]),
    done
  );
  assert.deepEqual(await until("account", withStatus("signedIn")), {
    status: "signedIn",
    code: "",
    url: "",
    error: "",
    email: "",
    plan: "",
    kind: "apiKey",
    baseUrl: address,
    model: "fake-model",
    models: [],
  });

  // The key stays across a restart of the host.
  await startTestHost();
  assert.equal(
    (await until("account", withStatus("signedIn")))?.kind,
    "apiKey"
  );

  assert.deepEqual(await call("chatSend", ["Hello", ""]), done);

  const messages = await until(
    "chat",
    settledChat((all) => all.at(-1)?.role === "assistant")
  );

  assert.deepEqual(messages.at(-1)?.text, "Hello from the API.");

  // An image reaches the API's model too.
  const image = { type: "image", data: "iVBORw0KGgo=", mimeType: "image/png" };

  assert.deepEqual(
    await call("chatSend", ["What is this?", "", [image]]),
    done
  );
  await until(
    "chat",
    settledChat((all) => all.at(-1)?.text === "I see an image.")
  );
  assert.deepEqual(await call("chatNew", []), done);
  assert.deepEqual(await call("accountSignOut", []), done);
  assert.equal((await until("account", withStatus("signedOut")))?.kind, "");
});

test("a sign-in that cannot reach ChatGPT says why", async () => {
  const failed = until("account", withStatus("failed"));
  assert.deepEqual(await call("accountSignIn", []), done);

  assert.match(
    JSON.stringify((await failed)?.error),
    /^"The host could not reach ChatGPT: getaddrinfo \w+ auth\.invalid"$/
  );
});

test("signing in opens OpenAI's page, then the host's own callback finishes it", async () => {
  const waiting = until("account", withStatus("waiting"));
  assert.deepEqual(await call("accountSignIn", []), done);
  assert.deepEqual(await waiting, {
    status: "waiting",
    code: "",
    url: "https://auth.openai.com/api/accounts/authorize?client_id=dynamic_agent_client",
    error: "",
    email: "",
    plan: "",
    kind: "",
    baseUrl: "",
    model: "",
    models: [],
  });
  assert.deepEqual(await until("account", withStatus("signedIn")), {
    status: "signedIn",
    code: "",
    url: "",
    error: "",
    email: "tester@example.com",
    plan: "plus",
    kind: "chatgpt",
    baseUrl: "",
    model: "faux-1",
    models: ["faux-1", "faux-2"],
  });
});

test("a todo added from the app's view is listed, and one without a title is refused", async () => {
  assert.deepEqual(await first("todosList"), []);
  assert.deepEqual(await call("todosAdd", ["Pack camera"]), done);
  assert.deepEqual(
    await call("todosAdd", ["  "]),
    refused("A todo needs a title.")
  );
  assert.deepEqual(await first("todosList"), [
    { id: "1", title: "Pack camera", done: false },
  ]);
});

test("an open list hears of a change without asking again", async () => {
  const ticked = until("todosList", (answer) =>
    rows(answer).some((todo) => todo.done === true) ? answer : undefined
  );

  assert.deepEqual(await call("todosSetDone", ["1", true]), done);
  assert.deepEqual(await ticked, [
    { id: "1", title: "Pack camera", done: true },
  ]);
  assert.deepEqual(
    await call("todosSetDone", ["99", true]),
    refused("No todo with id 99.")
  );
  assert.deepEqual(
    await call("todosNothing", []),
    refused("The todos app has no operation named nothing.")
  );
});

test("the assistant adds a todo with the app's tool, and the transcript says what it did", async () => {
  assert.deepEqual(
    await call("chatSend", ["  "]),
    refused("Write a message first.")
  );
  assert.deepEqual(
    await call("chatSend", ["Please add todo: Book train to Kraków", ""]),
    done
  );
  await until("todosList", (answer) =>
    todoTitles(answer).includes("Book train to Kraków") ? answer : undefined
  );

  const messages = await until(
    "chat",
    settledChat((all) => all.at(-1)?.text === "Done.")
  );

  assert.deepEqual(
    messages.map(({ id: _id, ...row }) => row),
    [
      said("user", "Please add todo: Book train to Kraków"),
      {
        role: "activity",
        text: '{"ok":true,"error":""}',
        title: "Todos · Add",
        detail: "Book train to Kraków",
        icon: "symbol:icon.todos",
        failed: false,
        images: [],
      },
      said("assistant", "Done."),
    ]
  );
});

test("a message sent beside an open app reaches the agent with the app's name, and the transcript without it", async () => {
  assert.deepEqual(
    await call("chatSend", ["Add todo: Call the vet", "todos"]),
    done
  );

  const messages = await until(
    "chat",
    settledChat((all) => all.length === 6 && all.at(-1)?.text === "Done.")
  );

  assert.equal(messages[3]?.text, "Add todo: Call the vet");
  assert.deepEqual(todoTitles(await first("todosList")), [
    "Pack camera",
    "Book train to Kraków",
    "Call the vet",
  ]);
});

test("the imp remembers what it is told, Settings shows it, and the person can make it forget", async () => {
  const atFirst = await until(
    "account",
    remembered(() => true)
  );

  assert.deepEqual(atFirst, []);
  assert.deepEqual(
    await call("chatSend", ["Please remember: Prefers trains to planes", ""]),
    done
  );
  assert.deepEqual(
    await until(
      "account",
      remembered((entries) => entries.length > 0)
    ),
    [
      {
        id: "user",
        title: "You",
        kind: "",
        facts: ["Prefers trains to planes"],
        links: [],
      },
    ]
  );
  await until(
    "chat",
    settledChat(
      (all) => all.at(-2)?.text === "Remembered 1 new fact about user."
    )
  );

  const forgotten = until(
    "account",
    remembered((entries) => entries.length === 0)
  );

  assert.deepEqual(await call("memoryForget", ["user", ""]), done);
  assert.deepEqual(await forgotten, []);
});

test("after a chat the imp remembers what it learned on its own, without a tool call", async () => {
  assert.deepEqual(
    await call("chatSend", ["By the way, I live in Gdańsk now.", ""]),
    done
  );

  const entries = await until(
    "account",
    remembered((all) => all.length > 0)
  );

  assert.deepEqual(
    entries.map(({ id, facts }) => ({ id, facts })),
    [{ id: "user", facts: ["Lives in Gdańsk"] }]
  );
  assert.deepEqual(await call("memoryForget", ["user", ""]), done);
});
