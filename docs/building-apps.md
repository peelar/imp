# Build an app

The imp builds apps for you when you ask. You can also write one yourself, or change one the imp made. An app is a folder, `client/apps/<id>/`, where `<id>` is lowercase letters and digits, such as `calendar`.

- `client/apps/todos/`
  - `app.json`: the app's name, description and icon
  - `server.ts`: its data and operations, run in a worker on the agent's computer
  - `app.tsx`: its screen, a React component built from Imp's kit

`host/src/studio/guide/GUIDE.md` is the guide the imp itself reads, and the most complete reference. This page walks through the same ideas with the Todos app.

## app.json

```json
{
  "id": "todos",
  "name": "Todos",
  "symbol": "symbol:icon.todos",
  "description": "A list of things to do. Your imp can read and change it."
}
```

The description tells the imp, later, what the app is for. `symbol` is the app's icon in the shell.

## server.ts

`server.ts` exports an `AppServer` (`sdk/app.ts`): its migrations and its operations. It runs in a worker with no packages, so it may only `import type` from the SDK.

```ts
import type { AppServer } from "../../../sdk/app.ts";

export default {
  // Migrations, in order. Never edit or remove one the data has had: add new ones at the end.
  schema: [
    "CREATE TABLE todos (id INTEGER PRIMARY KEY, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0)",
  ],
  operations: {
    list: {
      kind: "read",
      description:
        "List every todo, with its id, title and whether it is done.",
      params: {},
      run: async (_args, app) => {
        const rows = await app.db.all<{
          id: number;
          title: string;
          done: number;
        }>("SELECT id, title, done FROM todos ORDER BY id");
        return rows.map((row) => ({
          id: String(row.id),
          title: row.title,
          done: row.done === 1,
        }));
      },
    },
    setDone: {
      kind: "write",
      description: "Mark a todo done or not done.",
      params: { id: { type: "string" }, done: { type: "boolean" } },
      run: async ({ id, done }, app) => {
        const { changes } = await app.db.run(
          "UPDATE todos SET done = ? WHERE id = ?",
          done ? 1 : 0,
          Number(id)
        );
        return changes > 0
          ? { ok: true, error: "" }
          : { ok: false, error: `No todo with id ${id}.` };
      },
    },
  },
} satisfies AppServer;
```

- **Operation names are camelCase.** Each needs a `description`, which is what the imp searches, and `params` (`{}` for none). Param types are `string`, `number`, `integer`, `boolean` and `enum` (with `values`); `optional: true` makes one optional.
- **`app.db` is SQLite**, kept on the host: `all`, `get`, `run`, and `batch`, which runs statements in one transaction. The host applies the migrations a database has not had yet, before the first call.
- **`app.caller` says who called**: `owner` (you, on the screen), `imp`, `assistant` (another assistant over MCP) or `sync`. Store it with a write when the app should show who changed what.
- **A write may refuse** by returning `{ ok: false, error: "why" }`. Anything else counts as done.
- **Every operation is the imp's too**, unless it says `agent: false`. Use that only for what must stay yours.

## Reading a service

An app can read your services, such as GitHub, and keep a copy of what it needs in its database. It names every host it reads in `connections`, with the name of your key for it, and brings the data in with `sync`:

```ts
export default {
  schema: ["CREATE TABLE prs (id TEXT PRIMARY KEY, title TEXT NOT NULL)"],
  connections: [
    { host: "api.github.com", secret: "github", query: "/graphql" },
  ],
  sync: {
    every: "15m",
    run: async (app) => {
      const answer = await app.fetch(
        "https://api.github.com/search/issues?q=is:pr+is:open+author:@me"
      );
      if (answer.status !== 200) {
        throw new Error(`GitHub answered ${answer.status}`);
      }
      const { items } = JSON.parse(answer.body);
      await app.db.batch([
        { sql: "DELETE FROM prs" },
        ...items.map((pr) => ({
          sql: "INSERT INTO prs (id, title) VALUES (?, ?)",
          params: [String(pr.id), pr.title],
        })),
      ]);
    },
  },
  operations: {/* reads that answer from app.db */},
} satisfies AppServer;
```

- **`app.fetch` only reads, from the app's connections.** HTTPS on port 443, GET or HEAD, or POST to a connection's `query` path, because GraphQL APIs take reads by POST. It follows no redirect, and refuses a host that resolves to an address on your host's network. It answers `{ status, headers, body }` with the body as text.
- **Your key goes on the request at the host.** A connection's `secret` names one of your keys in Settings → Secrets. The host sends the request through the same proxy as the imp's commands, which puts the key on it and takes it out of the answer, and **Recent use** names the app. Without the key, `app.fetch` throws `needs secret <name>`; for `github`, which **Settings → Connections** adds when you connect GitHub, it throws `needs GitHub`.
- **`sync.every`** is `15m`, `1h`, `6h` or `1d`. See [Apps](apps.md#live-apps-reading-your-services) for when it runs.
- **`sync.watch`** lists up to five URLs that say when the service has something new, such as `https://api.github.com/notifications`. The host asks them itself, cheaply, and runs the sync when one's answer changed, waking the computer if it must. Each must be on one of the app's connections.
- **Keep each request small.** A service answers a request that runs too long with a 5xx, every time. GitHub's GraphQL API stops a query after about 10 seconds and answers 502 or 504; one search for 100 pull requests with their reviews, checks and files does it. Ask for the fields the screen shows, 25 to 50 items a request, and one search a request, and follow pages for more. Tell failures apart by status: 401 is the key, 403 its access or an organization's SSO (GitHub's `X-GitHub-SSO` header), 5xx the service failing or timing out.
- **Fetch everything, then write once.** One `app.db.batch` keeps the last good copy whole when a sync fails halfway. Throw on a failure, so the app's bar says why.

## app.tsx

The screen is a React component, the file's default export. The shell shows it in the app's tab, below its own bar, in a sandboxed frame with no origin of its own: it reaches nothing but the app's own operations, over a bridge to the shell (`client/src/frame/`). It imports only from `react` and `@imp/app`, Imp's kit (`sdk/kit.ts` lists all of it). The host builds each app's screen on its own, with esbuild, when the imp previews it or the shell asks for it (`host/src/studio/screens.ts`), so changing an app never rebuilds the shell.

- `useRead<T>("list")` is that read's answer, live: undefined until it arrives, then again after every write, yours or the imp's. Arguments follow the name, in the order of `params`. A screen has room for **two** live reads at most, since each is a live stream and browsers allow six connections per server; put everything the screen shows in one read's answer, as an object, and filter and sort in the screen.
- `useWrite("setDone")` is that write: call it with the write's params in order, `setDone(todo.id, !todo.done)`. It answers `{ ok, error }` and never throws.
- The screen keeps its own state with `useState`; it starts over each time the tab opens.

```tsx title="app.tsx"
import { startTransition, useState } from "react";
import {
  Button,
  Checkbox,
  FieldRow,
  ListRow,
  Page,
  TextField,
  useRead,
  useWrite,
} from "@imp/app";

type Todo = { id: string; title: string; done: boolean };

export default function Todos() {
  const list = useRead<Todo[]>("list") ?? [];
  const add = useWrite("add");
  const setDone = useWrite("setDone");
  const [draft, setDraft] = useState("");

  const submit = () => {
    if (draft.trim()) {
      startTransition(async () => {
        await add(draft.trim());
      });
      setDraft("");
    }
  };

  return (
    <Page>
      <FieldRow>
        <TextField
          value={draft}
          onChange={setDraft}
          onSubmit={submit}
          label="New todo"
          placeholder="Add a todo"
        />
        <Button
          variant="primary"
          onPress={submit}
          disabled={draft.trim() === ""}
        >
          Add
        </Button>
      </FieldRow>
      {list.map((todo) => (
        <ListRow key={todo.id}>
          <Checkbox
            checked={todo.done}
            onChange={(done) => {
              startTransition(async () => {
                await setDone(todo.id, done);
              });
            }}
            label={todo.title}
          />
        </ListRow>
      ))}
    </Page>
  );
}
```

Build the screen from the kit's parts (`Page`, `Stack`, `Row`, `Section`, `ListRow`, `Text` with its roles, `Button` with its variants, `TextField`, `Checkbox`, `Tabs`, `Empty`, `Callout` and the rest) and it looks like the rest of Imp, in light and dark ([The design system](design.md)): the kit has no colour, font or size props on purpose. The full Todos screen, in `client/apps/todos/app.tsx`, is a complete example.

## Try it

After you add or change an app in `client/apps/` by hand, restart the host (`pnpm start`), which reads the apps Imp ships when it starts, and run `node cloud/scripts/shipped.ts`, which writes the cloud's copy of them.

When the imp changes an app, it builds the screen through `preview_app`, and you see a preview with Save and Discard. See [Apps](apps.md) for how that works.
