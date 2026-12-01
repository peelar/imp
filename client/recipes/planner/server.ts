// Planner: what the person has on, each with its day, time, length and kind. One read answers a week at a time; the
// screen lays the week out itself.
import type { AppServer, Json } from "../../../sdk/app.ts";

const KINDS = ["work", "personal", "health", "social"] as const;

/** The host checks every call against `params` first, so an argument declared a string is one. */
const isText = (value: Json | undefined): value is string =>
  typeof value === "string";

const isNumber = (value: Json | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const textOf = (value: Json | undefined) => (isText(value) ? value.trim() : "");
const numberOf = (value: Json | undefined) => (isNumber(value) ? value : 0);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** What is wrong with an event, or "". */
function problem(title: string, date: string, time: string) {
  if (!title) {
    return "An event needs a title.";
  }

  if (!DAY.test(date)) {
    return "An event needs its day, as YYYY-MM-DD.";
  }

  return time && !TIME.test(time)
    ? "An event's time is HH:MM, such as 09:30, or none for all day."
    : "";
}

/** An event's fields, as `add` and `update` take them. */
const event = {
  title: { type: "string" },
  date: { type: "string", description: "The day, as YYYY-MM-DD." },
  time: {
    type: "string",
    optional: true,
    description: 'When it starts, as HH:MM; "" for all day.',
  },
  minutes: {
    type: "integer",
    optional: true,
    description: "How long it lasts; 60 unless said.",
  },
  kind: { type: "enum", values: KINDS, optional: true },
  note: { type: "string", optional: true },
} as const;

export default {
  schema: [
    "CREATE TABLE events (id INTEGER PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL DEFAULT '', minutes INTEGER NOT NULL DEFAULT 60, kind TEXT NOT NULL DEFAULT 'personal', note TEXT NOT NULL DEFAULT '')",
    "CREATE INDEX events_by_date ON events (date, time)",
  ],
  operations: {
    week: {
      kind: "read",
      description:
        'The events of the seven days from `start` (a Monday, YYYY-MM-DD), in order: each one\'s id, title, date, time (HH:MM, or "" for all day), minutes, kind and note.',
      params: { start: { type: "string" } },
      run: async ({ start }, app) => {
        const from = textOf(start);

        const rows = await app.db.all<{
          id: number;
          title: string;
          date: string;
          time: string;
          minutes: number;
          kind: string;
          note: string;
        }>(
          "SELECT id, title, date, time, minutes, kind, note FROM events WHERE date >= ? AND date < date(?, '+7 days') ORDER BY date, time, id",
          from,
          from
        );

        return rows.map((row) => ({ ...row, id: String(row.id) }));
      },
    },
    add: {
      kind: "write",
      description: "Put an event in the planner.",
      params: event,
      run: async ({ title, date, time, minutes, kind, note }, app) => {
        const wrong = problem(textOf(title), textOf(date), textOf(time));

        if (wrong) {
          return { ok: false, error: wrong };
        }

        await app.db.run(
          "INSERT INTO events (title, date, time, minutes, kind, note) VALUES (?, ?, ?, ?, ?, ?)",
          textOf(title),
          textOf(date),
          textOf(time),
          Math.max(5, Math.round(numberOf(minutes)) || 60),
          textOf(kind) || "personal",
          textOf(note)
        );

        return { ok: true, error: "" };
      },
    },
    update: {
      kind: "write",
      description: "Change an event.",
      params: { id: { type: "string" }, ...event },
      run: async ({ id, title, date, time, minutes, kind, note }, app) => {
        const wrong = problem(textOf(title), textOf(date), textOf(time));

        if (wrong) {
          return { ok: false, error: wrong };
        }

        const { changes } = await app.db.run(
          "UPDATE events SET title = ?, date = ?, time = ?, minutes = ?, kind = ?, note = ? WHERE id = ?",
          textOf(title),
          textOf(date),
          textOf(time),
          Math.max(5, Math.round(numberOf(minutes)) || 60),
          textOf(kind) || "personal",
          textOf(note),
          Number(textOf(id))
        );

        return changes > 0
          ? { ok: true, error: "" }
          : { ok: false, error: `No event with id ${textOf(id)}.` };
      },
    },
    remove: {
      kind: "write",
      description: "Delete an event. Deleting cannot be undone.",
      params: { id: { type: "string" } },
      run: async ({ id }, app) => {
        const { changes } = await app.db.run(
          "DELETE FROM events WHERE id = ?",
          Number(textOf(id))
        );

        return changes > 0
          ? { ok: true, error: "" }
          : { ok: false, error: `No event with id ${textOf(id)}.` };
      },
    },
  },
} satisfies AppServer;
