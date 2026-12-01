// The GitHub app's default screen. It is yours to change: ask your imp for another one. The data under it (server.ts)
// is Imp's. It reads `inbox` and writes `done`, `snooze` and `restore`; `showOrg`, `unshowOrg`, `hideRepo` and
// `unhideRepo` change the saved filters, which mark items `hidden`. This screen leaves hidden items out.
import { startTransition, useState } from "react";
import {
  Empty,
  IconButton,
  Link,
  ListRow,
  Page,
  Row,
  Stack,
  Tabs,
  Text,
  TextField,
  plural,
  useRead,
  useWrite,
} from "@imp/app";

type Item = {
  key: string;
  kind: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  author: string;
  draft: boolean;
  day: string;
  why: string;
  review: boolean;
  mine: boolean;
  assigned: boolean;
  notified: boolean;
  unread: boolean;
  status: string;
  until: string;
  hidden: boolean;
};

type Inbox = {
  synced: boolean;
  note: string;
  orgs: string[];
  hiddenRepos: string[];
  items: Item[];
};

const FILTERS = [
  { id: "inbox", label: "Inbox" },
  { id: "review", label: "Reviews" },
  { id: "mine", label: "Yours" },
  { id: "assigned", label: "Assigned" },
  { id: "notified", label: "Notifications" },
  { id: "snoozed", label: "Snoozed" },
  { id: "done", label: "Done" },
];

const KINDS = new Map([
  ["pr", "PR"],
  ["issue", "Issue"],
  ["ci", "CI"],
  ["discussion", "Talk"],
  ["release", "Release"],
]);

/** What each filter from Inbox to Notifications asks of an item in the inbox. */
const NARROWS = new Map<string, (item: Item) => boolean>([
  ["inbox", () => true],
  ["review", (item) => item.review],
  ["mine", (item) => item.mine],
  ["assigned", (item) => item.assigned],
  ["notified", (item) => item.notified],
]);

/** Whether an item is under a filter: the four between Inbox and Snoozed narrow the inbox. */
function under(item: Item, filter: string) {
  if (filter === "snoozed" || filter === "done") {
    return item.status === filter;
  }

  return item.status === "inbox" && (NARROWS.get(filter)?.(item) ?? false);
}

const matches = (item: Item, q: string) =>
  q === "" ||
  `${item.repo} #${item.number} ${item.title} ${item.author}`
    .toLowerCase()
    .includes(q);

function ItemRow({ item }: { item: Item }) {
  const done = useWrite("done");
  const snooze = useWrite("snooze");
  const restore = useWrite("restore");
  const where = item.number > 0 ? `${item.repo} #${item.number}` : item.repo;

  const written =
    item.author === "" ? item.day : `${item.author} · ${item.day}`;

  const by = item.until === "" ? written : `Snoozed until ${item.until}`;

  return (
    <ListRow
      unread={item.unread}
      testId={`github-item-${item.key}`}
      actions={
        item.status === "inbox" ? (
          <>
            <IconButton
              icon="check"
              label={`Done: ${item.title}`}
              onPress={() => {
                startTransition(async () => {
                  await done(item.key);
                });
              }}
              testId={`github-done-${item.key}`}
            />
            <IconButton
              icon="moon"
              label={`Snooze until tomorrow: ${item.title}`}
              onPress={() => {
                startTransition(async () => {
                  await snooze(item.key, 1);
                });
              }}
              testId={`github-snooze-${item.key}`}
            />
          </>
        ) : (
          <IconButton
            icon="back"
            label={`Back to the inbox: ${item.title}`}
            onPress={() => {
              startTransition(async () => {
                await restore(item.key);
              });
            }}
            testId={`github-restore-${item.key}`}
          />
        )
      }
    >
      <Stack gap="xs">
        <Text role="label" tone={item.unread ? "accent" : "muted"}>
          {KINDS.get(item.kind) ?? "Other"}
        </Text>
        {item.draft && (
          <Text role="label" tone="faint">
            Draft
          </Text>
        )}
      </Stack>
      <Stack gap="xs" grow>
        <Link href={item.url}>{item.title}</Link>
        <Row gap="sm" wrap align="baseline">
          <Text role="mono" tone="muted">
            {where}
          </Text>
          {item.why !== "" && (
            <Text role="small" tone={item.review ? "accent" : "muted"}>
              {item.why}
            </Text>
          )}
          <Text role="small" tone="faint">
            {by}
          </Text>
        </Row>
      </Stack>
    </ListRow>
  );
}

export default function GitHub() {
  const inbox = useRead<Inbox>("inbox");
  const [filter, setFilter] = useState("inbox");
  const [query, setQuery] = useState("");
  const items = (inbox?.items ?? []).filter((item) => !item.hidden);
  const q = query.trim().toLowerCase();
  const shown = items.filter((item) => under(item, filter) && matches(item, q));
  const waiting = items.filter((item) => item.status === "inbox");
  const reviews = waiting.filter((item) => item.review).length;
  const unread = waiting.filter((item) => item.unread).length;
  const synced = inbox?.synced ?? false;
  const cleared = q === "" ? "All clear" : "Nothing matches";

  return (
    <Page gap="lg">
      <Stack gap="xs">
        <Text role="display" level={1} testId="github-heading">
          {waiting.length === 0
            ? "Nothing needs you"
            : `${plural(waiting.length, "thing needs", "things need")} you`}
        </Text>
        <Text role="label" tone="muted">
          {`${plural(reviews, "review")} waiting · ${unread} unread`}
        </Text>
        {inbox && inbox.note !== "" && (
          <Text role="small" tone="muted" italic testId="github-note">
            {inbox.note}
          </Text>
        )}
      </Stack>
      <Tabs
        value={filter}
        onChange={setFilter}
        label="Filter"
        testId="github-filter"
        tabs={FILTERS.map((f) => ({
          ...f,
          count: items.filter((item) => under(item, f.id)).length,
        }))}
      />
      <TextField
        value={query}
        onChange={setQuery}
        type="search"
        icon="search"
        label="Filter items"
        placeholder="Filter by repo, title, author or number"
        testId="github-search"
      />
      {shown.length > 0 ? (
        <Stack gap="none">
          {shown.map((item) => (
            <ItemRow key={item.key} item={item} />
          ))}
        </Stack>
      ) : (
        <Empty
          testId="github-empty"
          title={synced ? cleared : "Not synced yet"}
        >
          {synced
            ? "Ask your imp in Chat to review, reply or merge: it acts on GitHub for you."
            : "What needs you shows here once the app syncs. It reads GitHub as you, once GitHub is connected."}
        </Empty>
      )}
    </Page>
  );
}
