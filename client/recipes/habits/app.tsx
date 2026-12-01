// Habits: the answer first (today's habits, each a check, and how many are done), then each habit's streak and its
// last months as a calendar. The one main action, New habit, opens a Sheet; a habit's Menu deletes it.
import { startTransition, useState } from "react";
import { format, parseISO, subDays } from "date-fns";
import {
  Button,
  Card,
  Checkbox,
  Empty,
  Field,
  Grid,
  Header,
  Heatmap,
  Icon,
  ListRow,
  Menu,
  Page,
  Progress,
  Row,
  Section,
  Select,
  Sheet,
  Stack,
  Text,
  TextField,
  plural,
  useRead,
  useToday,
  useWrite,
} from "@imp/app";

type Habit = {
  id: string;
  name: string;
  icon: string;
  created: string;
  days: string[];
};

const ICONS = ["check", "book", "drop", "barbell", "leaf", "moon", "heart"];

const dayBefore = (day: string) =>
  format(subDays(parseISO(day), 1), "yyyy-MM-dd");

/** The days in a row the habit was done, up to today, or up to yesterday while today is still open. */
function streak(habit: Habit, today: string) {
  const done = new Set(habit.days);
  let day = done.has(today) ? today : dayBefore(today);
  let count = 0;

  while (done.has(day)) {
    count += 1;
    day = dayBefore(day);
  }

  return count;
}

/** The longest run of days in a row the habit was ever done. */
function best(habit: Habit) {
  const days = habit.days.toSorted();
  let longest = 0;
  let run = 0;
  let last = "";

  for (const day of days) {
    run = last && dayBefore(day) === last ? run + 1 : 1;
    longest = Math.max(longest, run);
    last = day;
  }

  return longest;
}

/** The Sheet that starts a habit. */
function AddSheet({ onClose }: { onClose: () => void }) {
  const add = useWrite("add");
  const today = useToday();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("check");
  const [error, setError] = useState("");

  const save = async () => {
    const reply = await add(name, icon, today);

    if (reply.ok) {
      onClose();
    } else {
      setError(reply.error);
    }
  };

  return (
    <Sheet
      open
      title="New habit"
      onClose={onClose}
      testId="habits-sheet"
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={() => {
              save().catch(() => {
                setError("The habit was not saved. Try again.");
              });
            }}
            disabled={!name.trim()}
            testId="habits-save"
          >
            Start
          </Button>
        </>
      }
    >
      <Stack gap="md">
        <Field label="Habit" hint="Something small, every day" error={error}>
          <TextField
            value={name}
            onChange={setName}
            label="Habit"
            placeholder="Read 20 minutes"
            autoFocus
          />
        </Field>
        <Field label="Icon">
          <Select
            value={icon}
            options={ICONS}
            onChange={setIcon}
            label="Icon"
          />
        </Field>
      </Stack>
    </Sheet>
  );
}

/** Today's habits, each a check. */
function Today({ habits }: { habits: readonly Habit[] }) {
  const setDone = useWrite("setDone");
  const today = useToday();
  const done = habits.filter((habit) => habit.days.includes(today)).length;

  return (
    <Section
      title={format(parseISO(today), "EEEE d MMMM")}
      aside={`${String(done)} of ${String(habits.length)} done`}
    >
      <Stack gap="ms">
        <Progress
          value={habits.length > 0 ? done / habits.length : 0}
          label="Done today"
        />
        <div>
          {habits.map((habit) => {
            const checked = habit.days.includes(today);

            return (
              <ListRow key={habit.id}>
                <Checkbox
                  checked={checked}
                  onChange={(next) => {
                    startTransition(async () => {
                      await setDone(habit.id, today, next);
                    });
                  }}
                  label={habit.name}
                  testId={`habit-done-${habit.id}`}
                />
                <Icon name={habit.icon} tone={checked ? "accent" : "muted"} />
                <Text role="lead" tone={checked ? "muted" : "strong"}>
                  {habit.name}
                </Text>
              </ListRow>
            );
          })}
        </div>
      </Stack>
    </Section>
  );
}

/** A habit's streak, its best and its calendar. */
function HabitCard({ habit }: { habit: Habit }) {
  const remove = useWrite("remove");
  const today = useToday();
  const now = streak(habit, today);

  return (
    <Card
      title={habit.name}
      aside={
        <Menu
          items={[
            {
              label: "Delete",
              tone: "danger",
              onPress: () => {
                startTransition(async () => {
                  await remove(habit.id);
                });
              },
            },
          ]}
          label={`${habit.name} options`}
        />
      }
    >
      <Stack gap="md">
        <Row gap="lg" align="baseline">
          <Text role="title" tone={now > 0 ? "accent" : "muted"}>
            {plural(now, "day")}
          </Text>
          <Text role="label" tone="muted">
            {`Best ${plural(best(habit), "day")}`}
          </Text>
        </Row>
        <Heatmap
          days={habit.days.map((date) => ({ date, value: 1 }))}
          weeks={17}
          label={`Days ${habit.name} was done`}
          format={() => "done"}
        />
      </Stack>
    </Card>
  );
}

export default function Habits() {
  const habits = useRead<Habit[]>("overview");
  const [adding, setAdding] = useState(false);
  const all = habits ?? [];

  return (
    <Page gap="xl" width="wide">
      <Header
        title="Habits"
        subtitle="A little every day, and the streaks to show for it"
        actions={
          <Button
            variant="primary"
            onPress={() => {
              setAdding(true);
            }}
            testId="habits-add"
          >
            New habit
          </Button>
        }
      />
      {habits && all.length === 0 && (
        <Empty title="No habits yet" testId="habits-empty">
          Start with one small thing you want to do every day.
        </Empty>
      )}
      {all.length > 0 && (
        <>
          <Today habits={all} />
          <Section title="Streaks">
            <Grid min="lg">
              {all.map((habit) => (
                <HabitCard key={habit.id} habit={habit} />
              ))}
            </Grid>
          </Section>
        </>
      )}
      {adding && (
        <AddSheet
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
    </Page>
  );
}
