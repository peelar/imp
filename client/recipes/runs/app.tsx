// Runs: the answer first (this week against the goal, with the last weeks as bars), then the half year's days as a
// heatmap and the runs, newest first. The one main action, Log a run, opens a Sheet; the unit and the goal sit in a
// Menu, and a row opens its run in the same Sheet to change it.
import { startTransition, useState } from "react";
import { addWeeks, format, isBefore, parseISO, startOfWeek } from "date-fns";
import {
  Badge,
  BarChart,
  Button,
  Empty,
  Field,
  Header,
  Heatmap,
  IconButton,
  Menu,
  Page,
  Progress,
  Row,
  Section,
  Select,
  Sheet,
  Stack,
  Stat,
  Stats,
  Table,
  TextArea,
  TextField,
  plural,
  useRead,
  useToday,
  useWrite,
} from "@imp/app";

type Run = {
  id: string;
  date: string;
  km: number;
  minutes: number;
  kind: string;
  note: string;
};

type Unit = "km" | "mi";

type Overview = { runs: Run[]; unit: Unit; goalKm: number };

const KINDS = ["easy", "long", "tempo", "intervals", "race"];
const KM_PER_MILE = 1.609344;
const WEEKS = 8;

/** A distance in the person's unit. */
const distance = (km: number, unit: Unit) =>
  unit === "mi" ? km / KM_PER_MILE : km;

/** Minutes per km or mile as "5:12". */
function pace(run: Pick<Run, "km" | "minutes">, unit: Unit) {
  const per = run.minutes / distance(run.km, unit);
  const whole = Math.floor(per);
  const seconds = Math.round((per - whole) * 60);

  return `${String(whole)}:${String(seconds).padStart(2, "0")}`;
}

/** The runs from `start` up to, not including, `end`, added up. */
function total(runs: readonly Run[], start: Date, end: Date) {
  const sum = { count: 0, km: 0, minutes: 0 };

  for (const run of runs) {
    const day = parseISO(run.date);

    if (!isBefore(day, start) && isBefore(day, end)) {
      sum.count += 1;
      sum.km += run.km;
      sum.minutes += run.minutes;
    }
  }

  return sum;
}

/** The distance of each of the last weeks up to `today`, oldest first, this week highlighted. */
function weeks(runs: readonly Run[], unit: Unit, today: string) {
  const now = startOfWeek(parseISO(today), { weekStartsOn: 1 });

  return Array.from({ length: WEEKS }, (_, index) => {
    const start = addWeeks(now, index - (WEEKS - 1));

    return {
      label: format(start, "d MMM"),
      value: distance(total(runs, start, addWeeks(start, 1)).km, unit),
      highlight: index === WEEKS - 1,
    };
  });
}

/** What the Sheet edits: a run's fields as typed. An id of "" logs a new run. */
type Form = {
  id: string;
  date: string;
  km: string;
  minutes: string;
  kind: string;
  note: string;
};

const blank = (today: string): Form => ({
  id: "",
  date: today,
  km: "",
  minutes: "",
  kind: "easy",
  note: "",
});

/** The Sheet that logs a run or changes one. */
function RunSheet({ form, onClose }: { form: Form; onClose: () => void }) {
  const add = useWrite("add");
  const update = useWrite("update");
  const [draft, setDraft] = useState(form);
  const [error, setError] = useState("");

  const set = (key: keyof Form) => (value: string) => {
    setDraft((before) => ({ ...before, [key]: value }));
  };

  const save = async () => {
    const { id, date, km, minutes, kind, note } = draft;
    const values = [date, Number(km), Number(minutes), kind, note];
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
      title={draft.id ? "Change run" : "Log a run"}
      onClose={onClose}
      testId="runs-sheet"
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={() => {
              save().catch(() => {
                setError("The run was not saved. Try again.");
              });
            }}
            disabled={!draft.km || !draft.minutes}
            testId="runs-save"
          >
            Save
          </Button>
        </>
      }
    >
      <Stack gap="md">
        <Field label="Day">
          <TextField
            type="date"
            value={draft.date}
            onChange={set("date")}
            label="Day"
          />
        </Field>
        <Row gap="md" align="start">
          <Field label="Distance" hint="Kilometres">
            <TextField
              type="number"
              value={draft.km}
              onChange={set("km")}
              label="Distance in km"
              autoFocus
            />
          </Field>
          <Field label="Time" hint="Minutes" error={error}>
            <TextField
              type="number"
              value={draft.minutes}
              onChange={set("minutes")}
              label="Time in minutes"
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
            placeholder="How it went"
            rows={3}
          />
        </Field>
      </Stack>
    </Sheet>
  );
}

/** This week's distance against last week's and the goal, its runs and pace, and the last weeks as bars. */
function ThisWeek({ overview }: { overview: Overview }) {
  const { runs, unit, goalKm } = overview;
  const today = useToday();
  const recent = weeks(runs, unit, today);
  const now = recent.at(-1)?.value ?? 0;
  const before = recent.at(-2)?.value ?? 0;
  const goal = distance(goalKm, unit);
  const start = startOfWeek(parseISO(today), { weekStartsOn: 1 });
  const week = total(runs, start, addWeeks(start, 1));
  const change = `${now >= before ? "+" : "−"}${Math.abs(now - before).toFixed(1)} on last week`;

  return (
    <Stack gap="lg">
      <Stats>
        <Stat
          label="This week"
          value={now.toFixed(1)}
          unit={unit}
          detail={goal > 0 ? `${change} · goal ${goal.toFixed(0)}` : change}
          tone={now >= before ? "success" : "muted"}
          testId="runs-week"
        />
        <Stat
          label="Runs"
          value={week.count}
          detail={`${plural(runs.length, "run")} in all`}
        />
        <Stat
          label="Pace"
          value={week.km > 0 ? pace(week, unit) : "—"}
          unit={`/${unit}`}
          detail="This week's average"
        />
      </Stats>
      {goal > 0 && (
        <Progress
          value={Math.min(1, now / goal)}
          label={`${now.toFixed(1)} of ${goal.toFixed(0)} ${unit} this week`}
        />
      )}
      <BarChart
        data={recent}
        label={`Distance per week, in ${unit}`}
        format={(value) => value.toFixed(0)}
      />
    </Stack>
  );
}

/** Every run, newest first; a row opens its run to change it. */
function RunTable({
  overview,
  onOpen,
}: {
  overview: Overview;
  onOpen: (run: Run) => void;
}) {
  const remove = useWrite("remove");
  const { runs, unit } = overview;

  return (
    <Section title="Runs" aside={plural(runs.length, "run")}>
      <Table
        label="Runs"
        columns={[
          { key: "date", label: "Day" },
          { key: "kind", label: "Kind" },
          { key: "distance", label: unit, align: "end", mono: true },
          { key: "pace", label: `/${unit}`, align: "end", mono: true },
          { key: "actions", label: "", align: "end" },
        ]}
        rows={runs.map((run) => ({
          id: run.id,
          date: format(parseISO(run.date), "EEE d MMM"),
          kind: (
            <Badge tone={run.kind === "race" ? "accent" : "neutral"}>
              {run.kind}
            </Badge>
          ),
          distance: distance(run.km, unit).toFixed(1),
          pace: pace(run, unit),
          actions: (
            <IconButton
              icon="delete"
              label={`Delete the run of ${run.date}`}
              onPress={() => {
                startTransition(async () => {
                  await remove(run.id);
                });
              }}
            />
          ),
        }))}
        onRowPress={(id) => {
          const run = runs.find((each) => each.id === id);

          if (run) {
            onOpen(run);
          }
        }}
        testId="runs-table"
      />
    </Section>
  );
}

/** The unit and the weekly goal, the screen's settings, in its Menu. */
function useSettings(overview: Overview | undefined) {
  const setUnit = useWrite("setUnit");
  const setGoal = useWrite("setGoal");
  const unit = overview?.unit ?? "km";

  return [
    {
      label: "Kilometres",
      checked: unit === "km",
      onPress: () => {
        startTransition(async () => {
          await setUnit("km");
        });
      },
    },
    {
      label: "Miles",
      checked: unit === "mi",
      onPress: () => {
        startTransition(async () => {
          await setUnit("mi");
        });
      },
    },
    ...[0, 20, 30, 40, 50].map((km) => ({
      label: km === 0 ? "No weekly goal" : `Goal: ${String(km)} km a week`,
      checked: overview?.goalKm === km,
      onPress: () => {
        startTransition(async () => {
          await setGoal(km);
        });
      },
    })),
  ];
}

export default function Runs() {
  const overview = useRead<Overview>("overview");
  const today = useToday();
  const menu = useSettings(overview);
  const [form, setForm] = useState<Form | undefined>(undefined);
  const runs = overview?.runs ?? [];
  const [last] = runs;
  const unit = overview?.unit ?? "km";

  return (
    <Page gap="xl" width="wide">
      <Header
        title="Runs"
        subtitle={
          last
            ? `Last run ${format(parseISO(last.date), "EEEE d MMMM")}`
            : "Every run, and how the weeks add up"
        }
        actions={
          <>
            <Button
              variant="primary"
              onPress={() => {
                setForm(blank(today));
              }}
              testId="runs-add"
            >
              Log a run
            </Button>
            <Menu items={menu} label="Units and goal" />
          </>
        }
      />
      {overview && runs.length === 0 && (
        <Empty title="No runs yet" testId="runs-empty">
          Log your first run, or ask your imp to add the ones you remember.
        </Empty>
      )}
      {overview && runs.length > 0 && (
        <>
          <ThisWeek overview={overview} />
          <Section title="The last half year">
            <Heatmap
              days={runs.map((run) => ({
                date: run.date,
                value: distance(run.km, unit),
              }))}
              label={`Distance per day, in ${unit}`}
              format={(value) => `${value.toFixed(1)} ${unit}`}
            />
          </Section>
          <RunTable
            overview={overview}
            onOpen={(run) => {
              setForm({
                ...run,
                km: String(run.km),
                minutes: String(run.minutes),
              });
            }}
          />
        </>
      )}
      {form && (
        <RunSheet
          form={form}
          onClose={() => {
            setForm(undefined);
          }}
        />
      )}
    </Page>
  );
}
