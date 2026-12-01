// Budget: what the person spent and earned, each entry with its day, amount, category and note, and a monthly limit for
// each category. One read answers everything the screen shows; the screen adds up the months and categories itself.
import type { AppServer, Json } from "../../../sdk/app.ts";

/** The host checks every call against `params` first, so an argument declared a string is one. */
const isText = (value: Json | undefined): value is string =>
  typeof value === "string";

const isNumber = (value: Json | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const textOf = (value: Json | undefined) => (isText(value) ? value.trim() : "");
const numberOf = (value: Json | undefined) => (isNumber(value) ? value : 0);

const ok = { ok: true, error: "" };

export default {
  schema: [
    "CREATE TABLE entries (id INTEGER PRIMARY KEY, date TEXT NOT NULL, amount REAL NOT NULL, category TEXT NOT NULL, note TEXT NOT NULL DEFAULT '')",
    "CREATE TABLE limits (category TEXT PRIMARY KEY, monthly REAL NOT NULL)",
    "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  ],
  operations: {
    overview: {
      kind: "read",
      description:
        "Every entry, newest first: its id, date (YYYY-MM-DD), amount (negative for money spent, positive for money in), category and note. Also each category's monthly limit, and the currency symbol the person uses.",
      params: {},
      run: async (_args, app) => {
        const [entries, limits, settings] = await Promise.all([
          app.db.all<{
            id: number;
            date: string;
            amount: number;
            category: string;
            note: string;
          }>(
            "SELECT id, date, amount, category, note FROM entries ORDER BY date DESC, id DESC"
          ),
          app.db.all<{ category: string; monthly: number }>(
            "SELECT category, monthly FROM limits ORDER BY category"
          ),
          app.db.all<{ key: string; value: string }>(
            "SELECT key, value FROM settings"
          ),
        ]);

        return {
          entries: entries.map((row) => ({ ...row, id: String(row.id) })),
          limits,
          currency:
            settings.find((row) => row.key === "currency")?.value ?? "€",
        };
      },
    },
    add: {
      kind: "write",
      description:
        "Record money spent (a negative amount) or money in (a positive one).",
      params: {
        date: { type: "string", description: "The day, as YYYY-MM-DD." },
        amount: {
          type: "number",
          description: "Negative for money spent, positive for money in.",
        },
        category: {
          type: "string",
          description: "Such as Groceries, Rent, Eating out or Salary.",
        },
        note: { type: "string", optional: true },
      },
      run: async ({ date, amount, category, note }, app) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(textOf(date))) {
          return { ok: false, error: "An entry needs its day, as YYYY-MM-DD." };
        }

        if (numberOf(amount) === 0) {
          return { ok: false, error: "An entry needs an amount." };
        }

        await app.db.run(
          "INSERT INTO entries (date, amount, category, note) VALUES (?, ?, ?, ?)",
          textOf(date),
          numberOf(amount),
          textOf(category) || "Other",
          textOf(note)
        );

        return ok;
      },
    },
    remove: {
      kind: "write",
      description: "Delete an entry. Deleting cannot be undone.",
      params: { id: { type: "string" } },
      run: async ({ id }, app) => {
        const { changes } = await app.db.run(
          "DELETE FROM entries WHERE id = ?",
          Number(textOf(id))
        );

        return changes > 0
          ? ok
          : { ok: false, error: `No entry with id ${textOf(id)}.` };
      },
    },
    setLimit: {
      kind: "write",
      description:
        "Set how much the person means to spend on a category each month; 0 removes the limit.",
      params: { category: { type: "string" }, monthly: { type: "number" } },
      run: async ({ category, monthly }, app) => {
        const name = textOf(category);

        await (numberOf(monthly) > 0
          ? app.db.run(
              "INSERT INTO limits (category, monthly) VALUES (?, ?) ON CONFLICT (category) DO UPDATE SET monthly = excluded.monthly",
              name,
              numberOf(monthly)
            )
          : app.db.run("DELETE FROM limits WHERE category = ?", name));

        return ok;
      },
    },
    setCurrency: {
      kind: "write",
      description: "Set the currency symbol amounts show with, such as € or $.",
      params: { symbol: { type: "string" } },
      run: async ({ symbol }, app) => {
        await app.db.run(
          "INSERT INTO settings (key, value) VALUES ('currency', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
          textOf(symbol).slice(0, 3) || "€"
        );

        return ok;
      },
    },
  },
} satisfies AppServer;
