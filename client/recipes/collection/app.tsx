// Collection: the answer first (how many, in how many groups, the favourites), then the items as cards, found by a
// search and a group, with the wish list in its own tab. The one main action, Add, opens a Sheet; a card opens its item
// in the same Sheet to change it, or to move it from the wish list into the collection.
import { startTransition, useState } from "react";
import { group as groupBy } from "d3-array";
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Grid,
  Header,
  Page,
  Row,
  Select,
  Sheet,
  Stack,
  Stat,
  Stats,
  Switch,
  Tabs,
  Text,
  TextArea,
  TextField,
  plural,
  useRead,
  useWrite,
} from "@imp/app";

type Item = {
  id: string;
  name: string;
  maker: string;
  year: number;
  group: string;
  rating: number;
  note: string;
  wanted: boolean;
};

/** What the Sheet edits: an item's fields as typed. An id of "" adds a new item. */
type Form = Omit<Item, "year" | "rating"> & { year: string; rating: string };

const blank = (wanted: boolean): Form => ({
  id: "",
  name: "",
  maker: "",
  year: "",
  group: "",
  rating: "0",
  note: "",
  wanted,
});

const RATINGS = [
  { value: "0", label: "Not rated" },
  ...[1, 2, 3, 4, 5].map((n) => ({
    value: String(n),
    label: "★".repeat(n) + "☆".repeat(5 - n),
  })),
];

/** The Sheet's fields. */
function ItemFields({
  draft,
  set,
  error,
}: {
  draft: Form;
  set: (key: keyof Form) => (value: string) => void;
  error: string;
}) {
  return (
    <Stack gap="md">
      <Field label="Name" error={error}>
        <TextField
          value={draft.name}
          onChange={set("name")}
          label="Name"
          autoFocus
        />
      </Field>
      <Row gap="md" align="start">
        <Field label="Made by">
          <TextField
            value={draft.maker}
            onChange={set("maker")}
            label="Made by"
          />
        </Field>
        <Field label="Year">
          <TextField
            type="number"
            value={draft.year}
            onChange={set("year")}
            label="Year"
          />
        </Field>
      </Row>
      <Row gap="md" align="start">
        <Field label="Group" hint="A genre, a region, a room">
          <TextField
            value={draft.group}
            onChange={set("group")}
            label="Group"
          />
        </Field>
        <Field label="Rating">
          <Select
            value={draft.rating}
            options={RATINGS}
            onChange={set("rating")}
            label="Rating"
          />
        </Field>
      </Row>
      <Field label="Note">
        <TextArea
          value={draft.note}
          onChange={set("note")}
          label="Note"
          rows={3}
        />
      </Field>
    </Stack>
  );
}

/** The Sheet that adds an item or changes one. */
function ItemSheet({ form, onClose }: { form: Form; onClose: () => void }) {
  const add = useWrite("add");
  const update = useWrite("update");
  const remove = useWrite("remove");
  const [draft, setDraft] = useState(form);
  const [error, setError] = useState("");

  const set = (key: keyof Form) => (value: string) => {
    setDraft((before) => ({ ...before, [key]: value }));
  };

  const save = async () => {
    const { id, name, maker, year, group, rating, note, wanted } = draft;

    const fields = [
      name,
      maker,
      Number(year) || 0,
      group,
      Number(rating),
      note,
      wanted,
    ];

    const reply = id ? await update(id, ...fields) : await add(...fields);

    if (reply.ok) {
      onClose();
    } else {
      setError(reply.error);
    }
  };

  return (
    <Sheet
      open
      title={draft.id ? draft.name : "Add to the collection"}
      onClose={onClose}
      testId="collection-sheet"
      actions={
        <>
          {draft.id && (
            <Button
              variant="quiet-danger"
              onPress={() => {
                startTransition(async () => {
                  await remove(draft.id);
                  onClose();
                });
              }}
            >
              Delete
            </Button>
          )}
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={() => {
              save().catch(() => {
                setError("It was not saved. Try again.");
              });
            }}
            disabled={!draft.name.trim()}
            testId="collection-save"
          >
            Save
          </Button>
        </>
      }
    >
      <Stack gap="lg">
        <ItemFields draft={draft} set={set} error={error} />
        <Switch
          checked={draft.wanted}
          onChange={(wanted) => {
            setDraft((before) => ({ ...before, wanted }));
          }}
          label="On the wish list"
        />
      </Stack>
    </Sheet>
  );
}

/** An item's card: its name, who made it and when, its group and rating. */
function ItemCard({ item, onOpen }: { item: Item; onOpen: () => void }) {
  return (
    <Card
      title={item.name}
      aside={item.year > 0 ? String(item.year) : undefined}
      onPress={onOpen}
      testId={`item-${item.id}`}
    >
      <Stack gap="sm">
        <Text tone="muted" lines={1}>
          {item.maker || "Unknown"}
        </Text>
        <Row justify="between">
          {item.group ? <Badge>{item.group}</Badge> : <span />}
          {item.rating > 0 && (
            <Text role="small" tone="accent">
              {"★".repeat(item.rating)}
            </Text>
          )}
        </Row>
      </Stack>
    </Card>
  );
}

/** How big the collection is, its groups and its favourites. */
function Summary({ owned }: { owned: readonly Item[] }) {
  const groups = groupBy(owned, (item) => item.group || "Other");
  const [biggest] = [...groups].toSorted((a, b) => b[1].length - a[1].length);

  return (
    <Stats>
      <Stat
        label="In the collection"
        value={owned.length}
        testId="collection-count"
      />
      <Stat
        label="Groups"
        value={groups.size}
        detail={biggest ? `Most in ${biggest[0]}` : undefined}
        tone="muted"
      />
      <Stat
        label="Favourites"
        value={owned.filter((item) => item.rating === 5).length}
        detail="Rated five stars"
        tone="accent"
      />
    </Stats>
  );
}

/** The items a search and a group find. */
function found(items: readonly Item[], query: string, group: string) {
  const words = query.trim().toLowerCase();

  return items.filter(
    (item) =>
      (group === "" || item.group === group) &&
      (words === "" ||
        `${item.name} ${item.maker} ${item.note}`.toLowerCase().includes(words))
  );
}

export default function Collection() {
  const items = useRead<Item[]>("items");
  const [tab, setTab] = useState("owned");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [form, setForm] = useState<Form | undefined>(undefined);
  const all = items ?? [];
  const owned = all.filter((item) => !item.wanted);
  const wanted = all.filter((item) => item.wanted);

  const groups = [
    ...new Set(all.flatMap((item) => (item.group ? [item.group] : []))),
  ].toSorted();

  const shown = found(tab === "owned" ? owned : wanted, query, group);

  return (
    <Page gap="xl" width="wide">
      <Header
        title="Collection"
        subtitle="What you have, and what you're after"
        actions={
          <Button
            variant="primary"
            onPress={() => {
              setForm(blank(tab === "wanted"));
            }}
            testId="collection-add"
          >
            Add
          </Button>
        }
      />
      {items && all.length === 0 && (
        <Empty title="Nothing collected yet" testId="collection-empty">
          Add the first thing you have, or ask your imp to add a list of them.
        </Empty>
      )}
      {all.length > 0 && (
        <>
          <Summary owned={owned} />
          <Stack gap="lg">
            <Tabs
              value={tab}
              tabs={[
                { id: "owned", label: "Collection", count: owned.length },
                { id: "wanted", label: "Wish list", count: wanted.length },
              ]}
              onChange={setTab}
              label="Collection or wish list"
            />
            <Row gap="md" wrap>
              <Stack grow>
                <TextField
                  type="search"
                  icon="search"
                  value={query}
                  onChange={setQuery}
                  label="Search"
                  placeholder="Search"
                />
              </Stack>
              {groups.length > 1 && (
                <Select
                  value={group}
                  options={[{ value: "", label: "Every group" }, ...groups]}
                  onChange={setGroup}
                  label="Group"
                />
              )}
            </Row>
            <Text role="label" tone="muted">
              {plural(shown.length, "item")}
            </Text>
            <Grid min="md">
              {shown.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  onOpen={() => {
                    setForm({
                      ...item,
                      year: item.year ? String(item.year) : "",
                      rating: String(item.rating),
                    });
                  }}
                />
              ))}
            </Grid>
          </Stack>
        </>
      )}
      {form && (
        <ItemSheet
          form={form}
          onClose={() => {
            setForm(undefined);
          }}
        />
      )}
    </Page>
  );
}
