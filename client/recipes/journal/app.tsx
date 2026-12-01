// Journal: today's page first, ready to write in, with the mood beside it; then the mood over the last weeks and the
// entries, newest first, with a search. On a wide window the past sits in a column beside today's page (app.css lays
// it out; the kit and the tokens give it its look).
import { startTransition, useState } from "react";
import { format, parseISO } from "date-fns";
import {
  Button,
  Card,
  Empty,
  Header,
  LineChart,
  Menu,
  Page,
  Row,
  Section,
  Segmented,
  Stack,
  Text,
  TextArea,
  TextField,
  plural,
  useRead,
  useToday,
  useWrite,
} from "@imp/app";

type Entry = { date: string; text: string; mood: number };

const MOODS = [
  { value: "1", label: "Low" },
  { value: "2", label: "Meh" },
  { value: "3", label: "Okay" },
  { value: "4", label: "Good" },
  { value: "5", label: "Great" },
];

const moodName = (mood: number) =>
  MOODS.find((each) => Number(each.value) === mood)?.label ?? "";

/** Today's page: what the person wrote today, or a fresh one, and the mood. */
function TodayPage({ entry }: { entry: Entry | undefined }) {
  const write = useWrite("write");
  const today = useToday();
  const [text, setText] = useState(entry?.text ?? "");
  const [mood, setMood] = useState(String(entry?.mood ?? 3));
  const [said, setSaid] = useState("");
  const changed = text !== (entry?.text ?? "") || Number(mood) !== entry?.mood;

  const save = async () => {
    const reply = await write(today, text, Number(mood));

    setSaid(reply.ok ? "Saved" : reply.error);
  };

  return (
    <Section
      title={format(parseISO(today), "EEEE d MMMM")}
      aside={said || (entry ? "Written today" : "")}
    >
      <Stack gap="md">
        <TextArea
          value={text}
          onChange={(next) => {
            setText(next);
            setSaid("");
          }}
          onSubmit={() => {
            save().catch(() => {
              setSaid("Not saved. Try again.");
            });
          }}
          label="Today's entry"
          placeholder="How was today?"
          rows={8}
          testId="journal-text"
        />
        <Row justify="between" wrap gap="md">
          <Segmented
            value={mood}
            options={MOODS}
            onChange={setMood}
            label="Mood"
          />
          <Button
            variant="primary"
            onPress={() => {
              save().catch(() => {
                setSaid("Not saved. Try again.");
              });
            }}
            disabled={!text.trim() || !changed}
            testId="journal-save"
          >
            Save
          </Button>
        </Row>
      </Stack>
    </Section>
  );
}

/** The mood over the last entries, oldest first. */
function Mood({ entries }: { entries: readonly Entry[] }) {
  const recent = entries.slice(0, 30).toReversed();

  if (recent.length < 2) {
    return null;
  }

  return (
    <Section
      title="Mood"
      aside={`Last ${plural(recent.length, "entry", "entries")}`}
    >
      <LineChart
        data={recent.map((entry) => ({
          label: format(parseISO(entry.date), "d MMM"),
          value: entry.mood,
        }))}
        label="Mood per entry, from 1 (low) to 5 (great)"
        format={(value) => moodName(Math.round(value))}
        height="sm"
      />
    </Section>
  );
}

/** The entries before today, newest first, found by a search. */
function Past({ entries }: { entries: readonly Entry[] }) {
  const remove = useWrite("remove");
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();

  const shown = words
    ? entries.filter((entry) => entry.text.toLowerCase().includes(words))
    : entries;

  return (
    <Section title="Before" aside={plural(shown.length, "entry", "entries")}>
      <Stack gap="md">
        <TextField
          type="search"
          icon="search"
          value={query}
          onChange={setQuery}
          label="Search the journal"
          placeholder="Search"
        />
        {shown.length === 0 && <Text tone="muted">Nothing found.</Text>}
        {shown.map((entry) => (
          <Card
            key={entry.date}
            title={format(parseISO(entry.date), "EEEE d MMMM yyyy")}
            aside={
              <Menu
                items={[
                  {
                    label: "Delete",
                    tone: "danger",
                    onPress: () => {
                      startTransition(async () => {
                        await remove(entry.date);
                      });
                    },
                  },
                ]}
                label={`Entry of ${entry.date} options`}
              />
            }
          >
            <Stack gap="sm">
              <Text role="label" tone="accent">
                {moodName(entry.mood)}
              </Text>
              <Text lines={4}>{entry.text}</Text>
            </Stack>
          </Card>
        ))}
      </Stack>
    </Section>
  );
}

export default function Journal() {
  const entries = useRead<Entry[]>("entries");
  const today = useToday();
  const all = entries ?? [];
  const written = all.find((entry) => entry.date === today);
  const before = all.filter((entry) => entry.date !== today);

  return (
    <Page gap="xl" width="wide">
      <Header
        title="Journal"
        subtitle={
          all.length > 0
            ? `${plural(all.length, "day")} written`
            : "A few lines a day"
        }
      />
      {entries && (
        <div className="journal">
          <div className="journal-today">
            {/* Keyed by the day, so a new day starts a fresh page. */}
            <TodayPage
              key={`${today}-${written ? "written" : "new"}`}
              entry={written}
            />
          </div>
          <div className="journal-past">
            <Mood entries={all} />
            {before.length > 0 ? (
              <Past entries={before} />
            ) : (
              <Empty title="Nothing before today" testId="journal-empty">
                What you write each day collects here.
              </Empty>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}
