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

## Start from a recipe

`apps/recipes/` holds finished apps, each built the way this guide asks: `runs` (a tracker with weekly bars and a calendar), `reading` (shelves of cards with progress), `budget` (money by month and category, against limits), `habits` (today's checks and streaks), `people` (who to get back to, with a timeline), `journal` (a page a day, mood over time, a two-column layout in app.css), `planner` (a week, a column a day) and `collection` (a searchable gallery with a wish list). For a new app, copy the closest one into `apps/<id>/`, keep `app.json`'s id and give it the app's name, then change the data, the operations and the screen into what the user asked for. Read one even when none is close: it shows how the parts fit.

## app.tsx

The screen is a React component, the file's default export. The shell shows it in the app's tab, below its own bar and inside a scroll, in a sandboxed frame: it reaches nothing but the app's own operations, and loads nothing from the network. It imports from `react`, `@imp/app` (the kit; `apps/kit.ts` lists every part with its props) and these libraries, which the frame carries:

- `date-fns`: dates. `format`, `parseISO`, `startOfWeek`, `addDays`, `differenceInCalendarDays`, …
- `d3-array`: numbers. `sum`, `mean`, `rollup`, `group`, `bin`, …
- `d3-scale` and `d3-shape`: scales and SVG paths, for a chart the kit lacks.

Nothing else: `preview_app` refuses any other import.

- `useRead<T>("overview")` is that read's answer, live: undefined until it arrives, then again after every write, by the user or by you. Arguments follow the name, in the order of `params`. **Use one read**: each is a live stream, and the shell has room for two at most. Put everything the screen shows in one read's answer, as an object, and filter, group and add up in the screen.
- `useWrite("add")` is that write: call it with the write's params in order, `add(date, km)`. It answers `{ ok, error }` and never throws; show `error` beside the field it's about. Run a write from a press with `startTransition(async () => { await add(…); })`.
- `useToday()` is today as YYYY-MM-DD. Work out weeks and streaks from it; never call `new Date()` while rendering.
- `preview_app` refuses a screen that reads or writes an operation server.ts does not have, or reads a write.
- Keep the screen's own state with `useState`; it starts over each time the tab opens. A setting the screen must remember (a unit, a goal) goes through a write.

## Design

Imp's look is the "Catalogue": white paper, black ink, square corners, one cobalt accent, a display serif for titles and numbers, small mono capitals for labels. The kit's parts carry it in light and dark, so build every screen from them and it looks like Imp. An app that is a form and a list looks unfinished: give the person the answer they open the app for.

- **Lead with the answer.** Start with `Header` (the title, a line that says something true now, such as "Last run Tuesday" or "3 people to get back to", and the actions). Then what matters most, large: `Stats` of two to four `Stat`s (this week against last, with a `detail` in a `tone`), today's list, what's next. Charts and history come after.
- **One main action.** The `Header`'s one `primary` Button ("Log a run", "Add a book") opens a `Sheet` with the form. Never put a form at the top of the screen. Quieter choices (units, sorting, a goal) go in a `Menu`; a row's own actions in its `Menu` or an `IconButton`.
- **Show the shape of the data.** Over time: `BarChart` per week or month, the current one `highlight`ed, or `LineChart` for a trend. Days: `Heatmap`. Against a target: `Progress` with words beside it ("214 of 502 pages"). Many things: `Grid` of `Card`s to look over, `Table` to compare columns, `ListRow`s in `Section`s to work through, `Timeline` for a history.
- **Width.** `Page width="wide"` for a dashboard of stats, charts and grids; the default reading width for lists and forms. Both are one column on a phone.
- **Words.** Plain and specific: "Get back to", "Read in 2026", "Nothing planned today". `plural(n, "run")`, `when(date)`. Badges for states ("Overdue", "Race").
- **Empty and early.** `Empty` with what to do first ("Log your first run, or ask your imp to add the ones you remember"). When this month or week has nothing yet, show the last one rather than a wall of zeros.

Icons are the kit's `Icon` and `IconButton`, by name, and app.json's `symbol` is one too, as `symbol:icon.<name>`: activity add arrow-left arrow-right barbell bell bicycle book bookmark calendar camera chart chat check clock coffee compose delete document drop ellipsis eye filter fire flag folder gift globe heart home key leaf lightbulb link list lock mail map microphone money moon music note notebook package pencil people person phone pin play receipt refresh repeat rocket search send settings share sparkles star sun tag target timer todos trophy wallet warning.

### app.css

An optional `app.css` beside app.tsx lays the screen out where the kit's `Stack`, `Row` and `Grid` can't, such as the planner's seven columns or the journal's two. Give plain `div`s and `section`s a class and style them there. It takes every colour, font and space from the design tokens: `var(--ink-strong)`, `var(--ink-muted)`, `var(--accent)`, `var(--surface-page)`, `var(--surface-soft)`, `var(--line-subtle)`, `var(--space-xs)` … `var(--space-xxl)`. `preview_app` refuses a colour, a font or a spacing in pixels of its own there and in app.tsx's style props, and `@import`, `url()` and `@font-face`. Use `@media (min-width: …rem)` for the desktop's layout, phone first.

## Look at it

`preview_app` answers with pictures of the screen, on a desktop in light and a phone in dark, read from the preview's data. Look at them as the user will and fix what's off before you tell them it's ready. A new app's preview is empty: add a few realistic entries with `run_action(…, draft: true)` (they stay in the preview, never reach the saved app) and call `look_at_app` to see it in use.

The build explains what it refuses, with the file, the line and the code there: read the message and fix that line.
