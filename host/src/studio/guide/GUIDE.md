# Building an Imp app

An app is a folder, `apps/<id>/`, with three files. `<id>` is lowercase letters and digits, such as `calendar`.

- `app.json`: `{ "id": "<id>", "name": "Calendar", "description": "…", "symbol": "symbol:calendar" }`. The description tells you, later, what the app is for.
- `server.ts`: the app's data and operations (below). It runs in a worker with no packages; it may only `import type` from `../sdk.ts`.
- `app.tsx`: the app's screen, a React component written with Imp's app kit (below).

## The loop

1. `app_code(app)` writes the app's current code into `apps/<id>/` (a working starter for a new app), with this guide, `apps/sdk.ts` (server.ts's types) and `apps/kit.ts` (the screen's kit, every component with its props).
2. Edit the three files.
3. `preview_app(app)` checks everything: server.ts loads, its migrations apply to a copy of the user's data, and the screen builds and uses only operations server.ts has. If something fails it says what and where; fix it and call `preview_app` again.
4. When it passes, the user sees the new version in the app's tab, on a copy of their data, with Save and Discard. Only the user saves. Ask them to try it, and keep improving it with each `preview_app` until they save.

To change an app that exists, start with `app_code` too: `apps/<id>/` in your workspace may be gone or old.

An app whose `app.json` says `"server": "imp"` comes with Imp: its `server.ts` and `app.json` are Imp's, and `preview_app` refuses a version that changes them. Change only its `app.tsx`. If the screen the user wants needs data the operations do not give, tell them what is missing. A setting the screen must remember, such as a filter, goes through one of the app's writes: the screen keeps nothing between visits. The GitHub app keeps saved filters this way: `inbox` answers `orgs`, `hiddenRepos` and each item's `hidden`, and `showOrg`, `unshowOrg`, `hideRepo` and `unhideRepo` change them.

## server.ts

```ts
import type { AppServer } from "../sdk.ts";

export default {
  // Migrations, in order. Never edit or remove one the user's data has had: add new ones at the end.
  schema: [
    "CREATE TABLE events (id INTEGER PRIMARY KEY, title TEXT NOT NULL, day TEXT NOT NULL)",
  ],
  operations: {
    events: {
      kind: "read",
      description: "Every event, with its id, title and day (YYYY-MM-DD).",
      params: {},
      run: async (_args, app) => {
        const rows = await app.db.all<{
          id: number;
          title: string;
          day: string;
        }>("SELECT id, title, day FROM events ORDER BY day");
        return rows.map((row) => ({
          id: String(row.id),
          title: row.title,
          day: row.day,
        }));
      },
    },
    addEvent: {
      kind: "write",
      description: "Add an event on a day.",
      params: {
        title: { type: "string" },
        day: { type: "string", description: "YYYY-MM-DD" },
      },
      run: async ({ title, day }, app) => {
        await app.db.run(
          "INSERT INTO events (title, day) VALUES (?, ?)",
          String(title),
          String(day)
        );
        return { ok: true, error: "" };
      },
    },
  },
} satisfies AppServer;
```

- Operation names are camelCase. Every operation needs a description and `params` (`{}` for none). Param types: `string`, `number`, `integer`, `boolean`, `enum` (with `values`); `optional: true` makes one optional.
- `app.db` is SQLite: `all`, `get`, `run`, `batch` (one transaction). Its data is the user's and stays across versions.
- `app.caller` says who made the call: `"owner"` (the user on the screen), `"imp"` (you, through `run_action`), `"assistant"` (another assistant over MCP) or `"sync"`. Store it with a write when the app should show who changed what, and read it inside `run`: each call has its own.
- A write may return `{ ok: false, error: "why" }` to refuse; anything else counts as done.
- The main agent (you, later, in chat) finds every operation with `find_actions` and runs it with `run_action`, so give each one a description that says what it does. Add operations only an agent needs, such as a calculation, freely. `agent: false` hides one from the agent; use it only for what must stay the user's.
- Answer what the screen shows and no more: every read's answer crosses to the screen whole.

## Reading a service: connections and sync

An app can read the user's services, such as their GitHub pull requests, and keep a copy current. It only reads: it cannot write to a service.

```ts
export default {
  schema: [
    "CREATE TABLE prs (id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL)",
  ],
  // Every host the app reads. `secret` names the user's key that goes on its requests; `query` is the one path it may
  // POST a read to, for a GraphQL API. The user sees this list before they save.
  connections: [
    { host: "api.github.com", secret: "github", query: "/graphql" },
  ],
  sync: {
    every: "15m", // or "1h", "6h", "1d"
    // Optional, at most 5: URLs that say when there is something new. The host asks them about once a minute, cheaply,
    // and runs the sync when one's answer changed.
    watch: ["https://api.github.com/notifications"],
    run: async (app) => {
      const answer = await app.fetch(
        "https://api.github.com/search/issues?q=is:pr+is:open+author:@me"
      );
      if (answer.status !== 200)
        throw new Error(`GitHub answered ${answer.status}`);
      const { items } = JSON.parse(answer.body);
      await app.db.batch([
        { sql: "DELETE FROM prs" },
        ...items.map((pr) => ({
          sql: "INSERT INTO prs (id, title, url) VALUES (?, ?, ?)",
          params: [String(pr.id), pr.title, pr.html_url],
        })),
      ]);
    },
  },
  operations: {/* reads that answer from app.db, as usual */},
} satisfies AppServer;
```

- `app.fetch(url, { method, headers, body })` answers `{ status, headers, body }`, the body as text. It reaches only the hosts in `connections`, over HTTPS, with GET or HEAD, or POST to a connection's `query` path. The host puts the user's key on the request; you never see it. It throws when a request breaks a rule, and `needs secret <name>` when the user has no such key: then call request_secret.
- The host runs `sync` on the live version: when its tab opens and the copy is due, on Sync now, on schedule while the user's computer is awake, and when a `watch` URL's answer changed. Never in a preview, so the preview shows the live data's copy. Fetch everything first, then write it in one `app.db.batch`, so a failure halfway keeps the last copy whole. Throw when something fails: the app's bar shows the error.
- Keep each request small. A service answers a request that runs too long with a 5xx, every time, so the sync never works. GitHub's GraphQL API stops a query after about 10 seconds and answers 502 or 504: one search for 100 pull requests with their reviews, checks and files is enough to do it. Ask only for the fields the screen shows, 25 to 50 items a request (follow the page or cursor for more), no list nested in a list nested in a list, and one search a request. GitHub's REST search (`/search/issues`) is quick for lists of issues and pull requests.
- Say why it failed by the status: 401 is the key; 403 is the key's access, or an organization's SSO (GitHub names it in the `X-GitHub-SSO` header); 5xx is the service failing or timing out, usually a request that is too big. Never blame the key for a 5xx.
- Operations answer from `app.db`, not from `app.fetch`: a read runs again after every write.

## app.tsx

The screen is a React component, the file's default export. The shell shows it in the app's tab, below its own bar and inside a scroll, in a sandboxed frame: it reaches nothing but the app's own operations. It imports only from `react` and `@imp/app`, the kit; `apps/kit.ts` lists everything the kit has.

- `useRead<T>("events")` is that read's answer, live: undefined until it arrives, then again after every write, by the user or by you. Arguments follow the name, in the order of `params`. **Use one read**: each is a live stream, and the shell has room for two at most. Put everything the screen shows in one read's answer, as an object, and filter and sort in the screen.
- `useWrite("addEvent")` is that write: call it with the write's params in order, `addEvent(title, day)`. It answers `{ ok, error }` and never throws.
- `preview_app` refuses a screen that reads or writes an operation server.ts does not have, or reads a write.
- Keep the screen's own state with `useState`; it starts over each time the tab opens.

```tsx
import { useState } from "react";
import {
  Button,
  FieldRow,
  ListRow,
  Page,
  Text,
  TextField,
  useRead,
  useWrite,
} from "@imp/app";

type Event = { id: string; title: string; day: string };

export default function Calendar() {
  const events = useRead<Event[]>("events") ?? [];
  const addEvent = useWrite("addEvent");
  const [title, setTitle] = useState("");
  const add = () => {
    if (title.trim()) {
      void addEvent(title.trim(), "2026-11-13");
      setTitle("");
    }
  };

  return (
    <Page>
      <FieldRow>
        <TextField
          value={title}
          onChange={setTitle}
          onSubmit={add}
          label="New event"
          placeholder="New event"
        />
        <Button
          variant="primary"
          onPress={add}
          disabled={!title.trim()}
          testId="event-add"
        >
          Add
        </Button>
      </FieldRow>
      {events.map((e) => (
        <ListRow key={e.id}>
          <Text role="mono" tone="muted">
            {e.day}
          </Text>
          <Text role="lead">{e.title}</Text>
        </ListRow>
      ))}
    </Page>
  );
}
```

Look: Imp's "Catalogue" style. White paper, black ink, square corners, one cobalt accent. Build the screen from the kit's parts (`Page`, `Stack`, `Row`, `Section`, `ListRow`, `Text` with its roles, `Button` with its variants, `TextField`, `Checkbox`, `Tabs`, `Empty`, `Callout`, …) and it looks like the rest of Imp, in light and dark: the kit has no colour, font or size props on purpose. Use plain elements (`div`, `span`) only to group kit parts; style them with no colours or fonts of their own. Icons are the kit's `Icon` and `IconButton`, by name, and app.json's `symbol` is one too, as `symbol:<name>`: back close compose add microphone send search copy more delete forward home person messages notifications settings repeat activity bookmark document list cart sort filter heart reply share ellipsis photo play pause moon pin link check checkmark at hashtag calendar book layers lock people stop circle alert pencil waveform info camera star chart sparkles refresh menu download package mail emoji translate bag phone article radio clock flag folder gift globe key leaf lightbulb money music note notebook rocket tag target timer trophy wallet.

The build explains what it refuses, with the file, the line and the code there: read the message and fix that line. The Todos app (`app_code("todos")`) is a complete example.
