// Budget: the answer first (this month's spending against what came in, and against last month), then where it went,
// each category against its limit, the last six months as bars and the entries. The one main action, Add, opens a
// Sheet; the currency sits in a Menu.
import { startTransition, useState } from "react";
import { rollup, sum } from "d3-array";
import { addMonths, format, parseISO } from "date-fns";
import {
  BarChart,
  Button,
  Empty,
  Field,
  Header,
  IconButton,
  Menu,
  Page,
  Progress,
  Row,
  Section,
  Segmented,
  Sheet,
  Stack,
  Stat,
  Stats,
  Table,
  Text,
  TextField,
  plural,
  useRead,
  useToday,
  useWrite,
} from "@imp/app";

type Entry = {
  id: string;
  date: string;
  amount: number;
  category: string;
  note: string;
};

type Overview = {
  entries: Entry[];
  limits: { category: string; monthly: number }[];
  currency: string;
};

/** "€1,240" or "−€32.50". */
const money = (amount: number, currency: string) => {
  const whole = Number.isInteger(amount);

  const digits = Math.abs(amount).toLocaleString("en-GB", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });

  return `${amount < 0 ? "−" : ""}${currency}${digits}`;
};

/** The month an entry falls in: YYYY-MM. */
const monthOf = (date: string) => date.slice(0, 7);

/** What went out in a month, by category, largest first. */
function spending(entries: readonly Entry[], month: string) {
  const out = entries.filter(
    (entry) => entry.amount < 0 && monthOf(entry.date) === month
  );

  return [
    ...rollup(
      out,
      (group) => -sum(group, (entry) => entry.amount),
      (entry) => entry.category
    ),
  ].toSorted((a, b) => b[1] - a[1]);
}

/** The Sheet that records money spent or money in. */
function AddSheet({ onClose }: { onClose: () => void }) {
  const add = useWrite("add");
  const today = useToday();
  const [way, setWay] = useState("out");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const save = async () => {
    const value = Math.abs(Number(amount)) * (way === "out" ? -1 : 1);
    const reply = await add(date, value, category, note);

    if (reply.ok) {
      onClose();
    } else {
      setError(reply.error);
    }
  };

  return (
    <Sheet
      open
      title="Add an entry"
      onClose={onClose}
      testId="budget-sheet"
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={() => {
              save().catch(() => {
                setError("The entry was not saved. Try again.");
              });
            }}
            disabled={!Number(amount) || !category.trim()}
            testId="budget-save"
          >
            Save
          </Button>
        </>
      }
    >
      <Stack gap="md">
        <Segmented
          value={way}
          options={[
            { value: "out", label: "Spent" },
            { value: "in", label: "Came in" },
          ]}
          onChange={setWay}
          label="Spent or came in"
        />
        <Row gap="md" align="start">
          <Field label="Amount" error={error}>
            <TextField
              type="number"
              value={amount}
              onChange={setAmount}
              label="Amount"
              autoFocus
            />
          </Field>
          <Field label="Day">
            <TextField
              type="date"
              value={date}
              onChange={setDate}
              label="Day"
            />
          </Field>
        </Row>
        <Field label="Category" hint="Such as Groceries, Rent or Salary">
          <TextField value={category} onChange={setCategory} label="Category" />
        </Field>
        <Field label="Note">
          <TextField value={note} onChange={setNote} label="Note" />
        </Field>
      </Stack>
    </Sheet>
  );
}

/** This month against what came in and against last month. */
function ThisMonth({ overview }: { overview: Overview }) {
  const { entries, currency } = overview;
  const month = monthOf(useToday());

  const before = monthOf(
    format(addMonths(parseISO(`${month}-01`), -1), "yyyy-MM-dd")
  );

  const spent = (when: string) =>
    sum(spending(entries, when), ([, total]) => total);

  const came = sum(
    entries.filter(
      (entry) => entry.amount > 0 && monthOf(entry.date) === month
    ),
    (entry) => entry.amount
  );

  const now = spent(month);
  const last = spent(before);

  return (
    <Stats>
      <Stat
        label="Spent this month"
        value={money(now, currency)}
        detail={
          last > 0
            ? `${money(Math.abs(now - last), currency)} ${now <= last ? "less" : "more"} than last month`
            : undefined
        }
        tone={now <= last ? "success" : "danger"}
        testId="budget-spent"
      />
      <Stat label="Came in" value={money(came, currency)} tone="muted" />
      <Stat
        label="Left"
        value={money(came - now, currency)}
        tone={came - now >= 0 ? "accent" : "danger"}
      />
    </Stats>
  );
}

/** Where this month's money went, each category against its limit, and the last six months. */
function WhereItWent({ overview }: { overview: Overview }) {
  const { entries, limits, currency } = overview;
  const today = useToday();
  const thisMonth = parseISO(`${monthOf(today)}-01`);
  const lastMonth = addMonths(thisMonth, -1);

  // Early in a month there's little to show yet: then last month's, until this one has spending.
  const now = spending(entries, monthOf(today));

  const [start, categories] =
    now.length > 0
      ? [thisMonth, now]
      : [lastMonth, spending(entries, format(lastMonth, "yyyy-MM"))];

  const months = Array.from({ length: 6 }, (_, index) => {
    const at = addMonths(thisMonth, index - 5);
    const key = format(at, "yyyy-MM");

    return {
      label: format(at, "MMM"),
      value: sum(spending(entries, key), ([, total]) => total),
      highlight: index === 5,
    };
  });

  return (
    <>
      <Section title="Where it went" aside={format(start, "MMMM")}>
        <Stack gap="md">
          {categories.length === 0 && (
            <Text tone="muted">Nothing spent this month yet.</Text>
          )}
          {categories.map(([category, total]) => {
            const limit = limits.find((each) => each.category === category);

            return (
              <Stack gap="xs" key={category}>
                <Row justify="between">
                  <Text role="lead">{category}</Text>
                  <Text
                    role="mono"
                    tone={limit && total > limit.monthly ? "danger" : "strong"}
                  >
                    {limit
                      ? `${money(total, currency)} of ${money(limit.monthly, currency)}`
                      : money(total, currency)}
                  </Text>
                </Row>
                {limit && (
                  <Progress
                    value={Math.min(1, total / limit.monthly)}
                    label={`${category} against its limit`}
                  />
                )}
              </Stack>
            );
          })}
        </Stack>
      </Section>
      <Section title="Six months">
        <BarChart
          data={months}
          label={`Spending per month, in ${currency}`}
          format={(value) => money(Math.round(value), currency)}
        />
      </Section>
    </>
  );
}

/** Every entry, newest first. */
function Entries({ overview }: { overview: Overview }) {
  const remove = useWrite("remove");
  const { entries, currency } = overview;

  return (
    <Section title="Entries" aside={plural(entries.length, "entry", "entries")}>
      <Table
        label="Entries"
        columns={[
          { key: "date", label: "Day" },
          { key: "category", label: "Category" },
          { key: "note", label: "Note" },
          { key: "amount", label: currency, align: "end", mono: true },
          { key: "actions", label: "", align: "end" },
        ]}
        rows={entries.map((entry) => ({
          id: entry.id,
          date: format(parseISO(entry.date), "d MMM"),
          category: entry.category,
          note: entry.note,
          amount: (
            <Text role="mono" tone={entry.amount > 0 ? "success" : "strong"}>
              {money(entry.amount, currency)}
            </Text>
          ),
          actions: (
            <IconButton
              icon="delete"
              label={`Delete ${entry.category} on ${entry.date}`}
              onPress={() => {
                startTransition(async () => {
                  await remove(entry.id);
                });
              }}
            />
          ),
        }))}
        testId="budget-entries"
      />
    </Section>
  );
}

export default function Budget() {
  const overview = useRead<Overview>("overview");
  const setCurrency = useWrite("setCurrency");
  const [adding, setAdding] = useState(false);
  const entries = overview?.entries ?? [];

  const menu = ["€", "$", "£", "zł"].map((symbol) => ({
    label: `Amounts in ${symbol}`,
    checked: overview?.currency === symbol,
    onPress: () => {
      startTransition(async () => {
        await setCurrency(symbol);
      });
    },
  }));

  return (
    <Page gap="xl" width="wide">
      <Header
        title="Budget"
        subtitle="Where your money goes, month by month"
        actions={
          <>
            <Button
              variant="primary"
              onPress={() => {
                setAdding(true);
              }}
              testId="budget-add"
            >
              Add
            </Button>
            <Menu items={menu} label="Currency" />
          </>
        }
      />
      {overview && entries.length === 0 && (
        <Empty title="Nothing recorded yet" testId="budget-empty">
          Add what you spent today, or ask your imp to add last month from your
          bank statement.
        </Empty>
      )}
      {overview && entries.length > 0 && (
        <>
          <ThisMonth overview={overview} />
          <WhereItWent overview={overview} />
          <Entries overview={overview} />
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
