// Planner: the answer first (what's next today), then the week, a column a day on a desktop and a list on a phone,
// with the arrows and This week to move through the weeks. The one main action, New event, opens a Sheet; an event
// opens in the same Sheet to change or delete it.
import { startTransition, useState } from "react";
import {
  addDays,
  addMinutes,
  addWeeks,
  format,
  parseISO,
  startOfWeek,
} from "date-fns";
import {
  Badge,
  Button,
  Callout,
  Field,
  Header,
  IconButton,
  Page,
  Row,
  Select,
  Sheet,
  Stack,
  Text,
  TextArea,
  TextField,
  plural,
  useRead,
  useToday,
  useWrite,
} from "@imp/app";

type Event = {
  id: string;
  title: string;
  date: string;
  time: string;
  minutes: number;
  kind: string;
  note: string;
};

const KINDS = ["work", "personal", "health", "social"];

const TONES = new Map<string, "accent" | "success" | "warning">([
  ["work", "accent"],
  ["health", "success"],
  ["social", "warning"],
]);

/** The tone of an event's kind. */
const toneOf = (kind: string) => TONES.get(kind) ?? "neutral";

const iso = (at: Date) => format(at, "yyyy-MM-dd");

/** "09:30–10:30", or "All day". */
function hours(event: Event) {
  if (!event.time) {
    return "All day";
  }

  const start = parseISO(`${event.date}T${event.time}`);

  return `${event.time}–${format(addMinutes(start, event.minutes), "HH:mm")}`;
}

/** What the Sheet edits: an event's fields as typed. An id of "" makes a new event. */
type Form = Omit<Event, "minutes"> & { minutes: string };

const blank = (date: string): Form => ({
  id: "",
  title: "",
  date,
  time: "09:00",
  minutes: "60",
  kind: "personal",
  note: "",
});

/** The Sheet's fields. */
function EventFields({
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
      <Field label="Title" error={error}>
        <TextField
          value={draft.title}
          onChange={set("title")}
          label="Title"
          autoFocus
        />
      </Field>
      <Row gap="md" align="start">
        <Field label="Day">
          <TextField
            type="date"
            value={draft.date}
            onChange={set("date")}
            label="Day"
          />
        </Field>
        <Field label="Starts" hint="Empty for all day">
          <TextField
            value={draft.time}
            onChange={set("time")}
            label="Starts"
            mono
          />
        </Field>
        <Field label="Minutes">
          <TextField
            type="number"
            value={draft.minutes}
            onChange={set("minutes")}
            label="Minutes"
          />
        </Field>
      </Row>
      <Field label="Kind">
        <Select
          value={draft.kind}
          options={KINDS}
          onChange={set("kind")}
          label="Kind"
        />
      </Field>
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

/** The Sheet that makes an event or changes one. */
function EventSheet({ form, onClose }: { form: Form; onClose: () => void }) {
  const add = useWrite("add");
  const update = useWrite("update");
  const remove = useWrite("remove");
  const [draft, setDraft] = useState(form);
  const [error, setError] = useState("");

  const set = (key: keyof Form) => (value: string) => {
    setDraft((before) => ({ ...before, [key]: value }));
  };

  const save = async () => {
    const { id, title, date, time, minutes, kind, note } = draft;
    const values = [title, date, time, Number(minutes), kind, note];
    const reply = id ? await update(id, ...values) : await add(...values);

    if (reply.ok) {
      onClose();
    } else {
      setError(reply.error);
    }
  };

  return (
    <Sheet
      open
      title={draft.id ? "Change event" : "New event"}
      onClose={onClose}
      testId="planner-sheet"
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
                setError("The event was not saved. Try again.");
              });
            }}
            disabled={!draft.title.trim()}
            testId="planner-save"
          >
            Save
          </Button>
        </>
      }
    >
      <EventFields draft={draft} set={set} error={error} />
    </Sheet>
  );
}

/** One day of the week: its name, and its events in order. */
function Day({
  date,
  events,
  today,
  onOpen,
}: {
  date: string;
  events: readonly Event[];
  today: string;
  onOpen: (event: Event) => void;
}) {
  const at = parseISO(date);

  return (
    <section className={`planner-day${date === today ? " planner-today" : ""}`}>
      <Row justify="between" align="baseline">
        <Text role="label" tone={date === today ? "accent" : "muted"}>
          {format(at, "EEE")}
        </Text>
        <Text role="title" tone={date < today ? "faint" : "strong"}>
          {format(at, "d")}
        </Text>
      </Row>
      <Stack gap="xs">
        {events.map((event) => (
          <button
            type="button"
            className="planner-event"
            key={event.id}
            onClick={() => {
              onOpen(event);
            }}
          >
            <Text role="small" tone="muted">
              {hours(event)}
            </Text>
            <Text role="lead" lines={2}>
              {event.title}
            </Text>
            <Badge tone={toneOf(event.kind)}>{event.kind}</Badge>
          </button>
        ))}
      </Stack>
    </section>
  );
}

/** What's next today, said first. */
function Next({ events, today }: { events: readonly Event[]; today: string }) {
  const left = events.filter((event) => event.date === today);
  const [next] = left;

  return (
    <Callout tone={next ? "accent" : "neutral"} testId="planner-next">
      {next
        ? `Today: ${plural(left.length, "thing")}, first ${next.title} (${hours(next)}).`
        : "Nothing planned today."}
    </Callout>
  );
}

export default function Planner() {
  const today = useToday();
  const thisWeek = iso(startOfWeek(parseISO(today), { weekStartsOn: 1 }));

  const [start, setStart] = useState(thisWeek);
  const events = useRead<Event[]>("week", start) ?? [];
  const [form, setForm] = useState<Form | undefined>(undefined);

  const days = Array.from({ length: 7 }, (_, index) =>
    iso(addDays(parseISO(start), index))
  );

  const move = (weeks: number) => iso(addWeeks(parseISO(start), weeks));

  return (
    <Page gap="lg" width="wide">
      <Header
        title="Planner"
        subtitle={`${format(parseISO(start), "d MMM")} – ${format(addDays(parseISO(start), 6), "d MMM yyyy")}`}
        actions={
          <>
            <IconButton
              icon="arrow-left"
              label="The week before"
              boxed
              onPress={() => {
                setStart(move(-1));
              }}
            />
            {start !== thisWeek && (
              <Button
                variant="secondary"
                onPress={() => {
                  setStart(thisWeek);
                }}
              >
                This week
              </Button>
            )}
            <IconButton
              icon="arrow-right"
              label="The week after"
              boxed
              onPress={() => {
                setStart(move(1));
              }}
            />
            <Button
              variant="primary"
              onPress={() => {
                setForm(blank(start === thisWeek ? today : start));
              }}
              testId="planner-add"
            >
              New event
            </Button>
          </>
        }
      />
      {start === thisWeek && <Next events={events} today={today} />}
      <div className="planner-week" data-testid="planner-week">
        {days.map((date) => (
          <Day
            key={date}
            date={date}
            today={today}
            events={events.filter((event) => event.date === date)}
            onOpen={(event) => {
              setForm({ ...event, minutes: String(event.minutes) });
            }}
          />
        ))}
      </div>
      {form && (
        <EventSheet
          form={form}
          onClose={() => {
            setForm(undefined);
          }}
        />
      )}
    </Page>
  );
}
