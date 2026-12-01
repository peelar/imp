// Habits: the habits the person keeps, and each day they did one. One read answers everything the screen shows; the
// screen works out today's list, the streaks and the calendar itself.
import type { AppServer, Json } from "../../../sdk/app.ts";

/** The host checks every call against `params` first, so an argument declared a string is one. */
const isText = (value: Json | undefined): value is string =>
  typeof value === "string";

const textOf = (value: Json | undefined) => (isText(value) ? value.trim() : "");

const ok = { ok: true, error: "" };

export default {
  schema: [
    "CREATE TABLE habits (id INTEGER PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT 'check', created TEXT NOT NULL)",
    "CREATE TABLE done (habit INTEGER NOT NULL REFERENCES habits (id) ON DELETE CASCADE, date TEXT NOT NULL, PRIMARY KEY (habit, date))",
  ],
  operations: {
    overview: {
      kind: "read",
      description:
        "Every habit (its id, name, icon and the day it was made) with the days it was done (YYYY-MM-DD, newest first).",
      params: {},
      run: async (_args, app) => {
        const [habits, done] = await Promise.all([
          app.db.all<{
            id: number;
            name: string;
            icon: string;
            created: string;
          }>("SELECT id, name, icon, created FROM habits ORDER BY id"),
          app.db.all<{ habit: number; date: string }>(
            "SELECT habit, date FROM done ORDER BY date DESC"
          ),
        ]);

        return habits.map((habit) => ({
          ...habit,
          id: String(habit.id),
          days: done.flatMap((row) =>
            row.habit === habit.id ? [row.date] : []
          ),
        }));
      },
    },
    add: {
      kind: "write",
      description: "Start keeping a habit.",
      params: {
        name: { type: "string", description: "Such as Read 20 minutes." },
        icon: {
          type: "enum",
          values: ["check", "book", "drop", "barbell", "leaf", "moon", "heart"],
          optional: true,
        },
        today: { type: "string", description: "Today, as YYYY-MM-DD." },
      },
      run: async ({ name, icon, today }, app) => {
        if (!textOf(name)) {
          return { ok: false, error: "A habit needs a name." };
        }

        await app.db.run(
          "INSERT INTO habits (name, icon, created) VALUES (?, ?, ?)",
          textOf(name),
          textOf(icon) || "check",
          textOf(today)
        );

        return ok;
      },
    },
    setDone: {
      kind: "write",
      description: "Mark a habit done or not done on a day.",
      params: {
        id: { type: "string" },
        date: { type: "string", description: "The day, as YYYY-MM-DD." },
        done: { type: "boolean" },
      },
      run: async ({ id, date, done }, app) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(textOf(date))) {
          return { ok: false, error: "A day is YYYY-MM-DD." };
        }

        await (done
          ? app.db.run(
              "INSERT OR IGNORE INTO done (habit, date) SELECT id, ? FROM habits WHERE id = ?",
              textOf(date),
              Number(textOf(id))
            )
          : app.db.run(
              "DELETE FROM done WHERE habit = ? AND date = ?",
              Number(textOf(id)),
              textOf(date)
            ));

        return ok;
      },
    },
    remove: {
      kind: "write",
      description:
        "Stop keeping a habit, and forget the days it was done. Deleting cannot be undone.",
      params: { id: { type: "string" } },
      run: async ({ id }, app) => {
        await app.db.batch([
          {
            sql: "DELETE FROM done WHERE habit = ?",
            params: [Number(textOf(id))],
          },
          {
            sql: "DELETE FROM habits WHERE id = ?",
            params: [Number(textOf(id))],
          },
        ]);

        return ok;
      },
    },
  },
} satisfies AppServer;
