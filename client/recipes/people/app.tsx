// People: the answer first (who is due a message, most overdue first), then everyone, each with when they last spoke.
// The one main action, Add someone, opens a Sheet; a person opens in a Sheet with their timeline and a note to add.
import { startTransition, useState } from "react";
import { differenceInCalendarDays, parseISO } from "date-fns";
import {
  Badge,
  Button,
  Empty,
  Field,
  Header,
  ListRow,
  Menu,
  Page,
  Section,
  Select,
  Sheet,
  Stack,
  Text,
  TextArea,
  TextField,
  Timeline,
  plural,
  useRead,
  useToday,
  useWrite,
  when,
} from "@imp/app";

type Talk = { id: string; date: string; note: string };

type Person = {
  id: string;
  name: string;
  about: string;
  every: number;
  talks: Talk[];
};

const EVERY = [
  { value: "7", label: "Every week" },
  { value: "14", label: "Every two weeks" },
  { value: "30", label: "Every month" },
  { value: "90", label: "Every three months" },
  { value: "365", label: "Every year" },
];

/** Days until the person is due, negative once overdue; undefined when they never spoke. */
function dueIn(person: Person, today: string) {
  const [last] = person.talks;

  return last
    ? person.every -
        differenceInCalendarDays(parseISO(today), parseISO(last.date))
    : undefined;
}

/** "Due in 5 days", "3 days overdue", "Never spoken". */
function dueWords(person: Person, today: string) {
  const days = dueIn(person, today);

  if (days === undefined) {
    return "Never spoken";
  }

  if (days === 0) {
    return "Due today";
  }

  return days > 0
    ? `Due in ${plural(days, "day")}`
    : `${plural(-days, "day")} overdue`;
}

/** Runs a write without waiting on it: the list shows whether it took. */
const press = (write: () => Promise<{ ok: boolean }>) => () => {
  startTransition(async () => {
    await write();
  });
};

/** The Sheet that adds someone. */
function AddSheet({ onClose }: { onClose: () => void }) {
  const add = useWrite("add");
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [every, setEvery] = useState("30");
  const [error, setError] = useState("");

  const save = async () => {
    const reply = await add(name, about, Number(every));

    if (reply.ok) {
      onClose();
    } else {
      setError(reply.error);
    }
  };

  return (
    <Sheet
      open
      title="Add someone"
      onClose={onClose}
      testId="people-sheet"
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={() => {
              save().catch(() => {
                setError("They were not added. Try again.");
              });
            }}
            disabled={!name.trim()}
            testId="people-save"
          >
            Add
          </Button>
        </>
      }
    >
      <Stack gap="md">
        <Field label="Name" error={error}>
          <TextField value={name} onChange={setName} label="Name" autoFocus />
        </Field>
        <Field label="Who they are" hint="Such as Old colleague from Acme">
          <TextField value={about} onChange={setAbout} label="Who they are" />
        </Field>
        <Field label="Keep in touch">
          <Select
            value={every}
            options={EVERY}
            onChange={setEvery}
            label="Keep in touch"
          />
        </Field>
      </Stack>
    </Sheet>
  );
}

/** A person's Sheet: a note to add, and every time they spoke. */
function PersonSheet({
  person,
  onClose,
}: {
  person: Person;
  onClose: () => void;
}) {
  const talked = useWrite("talked");
  const today = useToday();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const save = async () => {
    const reply = await talked(person.id, today, note);

    if (reply.ok) {
      setNote("");
    } else {
      setError(reply.error);
    }
  };

  return (
    <Sheet
      open
      title={person.name}
      onClose={onClose}
      testId="person-sheet"
      actions={
        <Button
          variant="primary"
          onPress={() => {
            save().catch(() => {
              setError("The note was not saved. Try again.");
            });
          }}
          testId="person-talked"
        >
          We spoke today
        </Button>
      }
    >
      <Stack gap="lg">
        {person.about && <Text tone="muted">{person.about}</Text>}
        <Field label="What you talked about" error={error}>
          <TextArea
            value={note}
            onChange={setNote}
            label="What you talked about"
            placeholder="Her new job, the trip in May"
            rows={3}
          />
        </Field>
        {person.talks.length > 0 ? (
          <Timeline
            items={person.talks.map((talk) => ({
              id: talk.id,
              when: when(talk.date),
              title: talk.note || "Spoke",
            }))}
          />
        ) : (
          <Text tone="muted">You haven’t recorded a talk yet.</Text>
        )}
      </Stack>
    </Sheet>
  );
}

/** One person's row: their name and who they are, when they're due, and their Menu. */
function PersonRow({ person, onOpen }: { person: Person; onOpen: () => void }) {
  const setEvery = useWrite("setEvery");
  const remove = useWrite("remove");
  const today = useToday();
  const days = dueIn(person, today);

  return (
    <ListRow
      onPress={onOpen}
      unread={days !== undefined && days < 0}
      testId={`person-${person.id}`}
      actions={
        <Menu
          items={[
            ...EVERY.map(({ value, label }) => ({
              label,
              checked: person.every === Number(value),
              onPress: press(
                async () => await setEvery(person.id, Number(value))
              ),
            })),
            {
              label: "Delete",
              tone: "danger" as const,
              onPress: press(async () => await remove(person.id)),
            },
          ]}
          label={`${person.name} options`}
        />
      }
    >
      <Stack gap="xxs" grow>
        <Text role="lead">{person.name}</Text>
        <Text role="small" tone="muted" lines={1}>
          {person.about ||
            (person.talks[0] ? `Last spoke ${when(person.talks[0].date)}` : "")}
        </Text>
      </Stack>
      <Badge tone={days !== undefined && days < 0 ? "warning" : "neutral"}>
        {dueWords(person, today)}
      </Badge>
    </ListRow>
  );
}

export default function People() {
  const people = useRead<Person[]>("people");
  const today = useToday();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState("");
  const all = people ?? [];
  const opened = all.find((person) => person.id === open);

  const due = all
    .filter((person) => (dueIn(person, today) ?? 0) <= 0)
    .toSorted((a, b) => (dueIn(a, today) ?? 0) - (dueIn(b, today) ?? 0));

  const dueIds = new Set(due.map((person) => person.id));
  const rest = all.filter((person) => !dueIds.has(person.id));

  const row = (person: Person) => (
    <PersonRow
      key={person.id}
      person={person}
      onOpen={() => {
        setOpen(person.id);
      }}
    />
  );

  return (
    <Page gap="xl">
      <Header
        title="People"
        subtitle={
          due.length > 0
            ? `${plural(due.length, "person", "people")} to get back to`
            : "Everyone you keep in touch with"
        }
        actions={
          <Button
            variant="primary"
            onPress={() => {
              setAdding(true);
            }}
            testId="people-add"
          >
            Add someone
          </Button>
        }
      />
      {people && all.length === 0 && (
        <Empty title="Nobody yet" testId="people-empty">
          Add someone you mean to keep in touch with, and how often.
        </Empty>
      )}
      {due.length > 0 && (
        <Section
          title="Get back to"
          aside={plural(due.length, "person", "people")}
        >
          <div>{due.map(row)}</div>
        </Section>
      )}
      {rest.length > 0 && (
        <Section
          title="Everyone else"
          aside={plural(rest.length, "person", "people")}
        >
          <div>{rest.map(row)}</div>
        </Section>
      )}
      {adding && (
        <AddSheet
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
      {opened && (
        <PersonSheet
          person={opened}
          onClose={() => {
            setOpen("");
          }}
        />
      )}
    </Page>
  );
}
