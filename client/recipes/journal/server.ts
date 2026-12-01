// Journal: one entry a day, with its words and the person's mood. One read answers everything the screen shows; the
// screen works out today's entry, the mood over time and the search itself.
import type { AppServer, Json } from "../../../sdk/app.ts";

/** The host checks every call against `params` first, so an argument declared a string is one. */
const isText = (value: Json | undefined): value is string =>
  typeof value === "string";

const isNumber = (value: Json | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const textOf = (value: Json | undefined) => (isText(value) ? value.trim() : "");
const numberOf = (value: Json | undefined) => (isNumber(value) ? value : 0);

export default {
  schema: [
    "CREATE TABLE entries (date TEXT PRIMARY KEY, text TEXT NOT NULL, mood INTEGER NOT NULL DEFAULT 3)",
  ],
  operations: {
    entries: {
      kind: "read",
      description:
        "Every entry, newest first: its date (YYYY-MM-DD, one entry a day), its text and the mood, from 1 (low) to 5 (great).",
      params: {},
      run: async (_args, app) =>
        await app.db.all<{ date: string; text: string; mood: number }>(
          "SELECT date, text, mood FROM entries ORDER BY date DESC"
        ),
    },
    write: {
      kind: "write",
      description:
        "Write the entry for a day, in place of the one it had: its text and the mood from 1 to 5.",
      params: {
        date: { type: "string", description: "The day, as YYYY-MM-DD." },
        text: { type: "string" },
        mood: { type: "integer", description: "From 1 (low) to 5 (great)." },
      },
      run: async ({ date, text, mood }, app) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(textOf(date))) {
          return { ok: false, error: "A day is YYYY-MM-DD." };
        }

        if (!textOf(text)) {
          return { ok: false, error: "Write something first." };
        }

        await app.db.run(
          "INSERT INTO entries (date, text, mood) VALUES (?, ?, ?) ON CONFLICT (date) DO UPDATE SET text = excluded.text, mood = excluded.mood",
          textOf(date),
          textOf(text),
          Math.max(1, Math.min(5, Math.round(numberOf(mood)) || 3))
        );

        return { ok: true, error: "" };
      },
    },
    remove: {
      kind: "write",
      description: "Delete a day's entry. Deleting cannot be undone.",
      params: { date: { type: "string" } },
      run: async ({ date }, app) => {
        const { changes } = await app.db.run(
          "DELETE FROM entries WHERE date = ?",
          textOf(date)
        );

        return changes > 0
          ? { ok: true, error: "" }
          : { ok: false, error: `No entry on ${textOf(date)}.` };
      },
    },
  },
} satisfies AppServer;
