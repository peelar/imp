// Runs: a log of runs, each with its day, distance, time and kind, and the person's unit and weekly goal. One read
// answers everything the screen shows; the screen works out the weeks, the totals and the pace itself.
import type { AppServer, Json } from "../../../sdk/app.ts";

const KINDS = ["easy", "long", "tempo", "intervals", "race"] as const;

/** The host checks every call against `params` first, so an argument declared a string is one. */
const isText = (value: Json | undefined): value is string =>
  typeof value === "string";

const isNumber = (value: Json | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const textOf = (value: Json | undefined) => (isText(value) ? value.trim() : "");
const numberOf = (value: Json | undefined) => (isNumber(value) ? value : 0);

/** What is wrong with a run, or "". */
function problem(date: string, km: number, minutes: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return "A run needs its day, as YYYY-MM-DD.";
  }

  if (km <= 0 || km > 500) {
    return "A run's distance is more than 0 and at most 500 km.";
  }

  return minutes <= 0 || minutes > 3000
    ? "A run's time is more than 0 minutes and at most 50 hours."
    : "";
}

/** A run's fields, as `add` and `update` take them. */
const run = {
  date: { type: "string", description: "The day, as YYYY-MM-DD." },
  km: { type: "number", description: "The distance in kilometres." },
  minutes: { type: "number", description: "How long it took, in minutes." },
  kind: { type: "enum", values: KINDS, description: "What kind of run." },
  note: { type: "string", optional: true, description: "How it went." },
} as const;

/** Keeps one setting. */
const SET =
  "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value";

export default {
  schema: [
    "CREATE TABLE runs (id INTEGER PRIMARY KEY, date TEXT NOT NULL, km REAL NOT NULL, minutes REAL NOT NULL, kind TEXT NOT NULL DEFAULT 'easy', note TEXT NOT NULL DEFAULT '')",
    "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  ],
  operations: {
    overview: {
      kind: "read",
      description:
        "Every run, newest first (its id, date, km, minutes, kind and note), and the settings: the unit the person reads distances in (km or mi) and their weekly goal in km (0 for none).",
      params: {},
      run: async (_args, app) => {
        const [runs, settings] = await Promise.all([
          app.db.all<{
            id: number;
            date: string;
            km: number;
            minutes: number;
            kind: string;
            note: string;
          }>(
            "SELECT id, date, km, minutes, kind, note FROM runs ORDER BY date DESC, id DESC"
          ),
          app.db.all<{ key: string; value: string }>(
            "SELECT key, value FROM settings"
          ),
        ]);

        const setting = (key: string) =>
          settings.find((row) => row.key === key)?.value;

        return {
          runs: runs.map((row) => ({ ...row, id: String(row.id) })),
          unit: setting("unit") === "mi" ? "mi" : "km",
          goalKm: Number(setting("goalKm") ?? 0) || 0,
        };
      },
    },
    add: {
      kind: "write",
      description: "Log a run.",
      params: run,
      run: async ({ date, km, minutes, kind, note }, app) => {
        const day = textOf(date);
        const wrong = problem(day, numberOf(km), numberOf(minutes));

        if (wrong) {
          return { ok: false, error: wrong };
        }

        await app.db.run(
          "INSERT INTO runs (date, km, minutes, kind, note) VALUES (?, ?, ?, ?, ?)",
          day,
          numberOf(km),
          numberOf(minutes),
          textOf(kind) || "easy",
          textOf(note)
        );

        return { ok: true, error: "" };
      },
    },
    update: {
      kind: "write",
      description: "Change a run.",
      params: { id: { type: "string" }, ...run },
      run: async ({ id, date, km, minutes, kind, note }, app) => {
        const day = textOf(date);
        const wrong = problem(day, numberOf(km), numberOf(minutes));

        if (wrong) {
          return { ok: false, error: wrong };
        }

        const { changes } = await app.db.run(
          "UPDATE runs SET date = ?, km = ?, minutes = ?, kind = ?, note = ? WHERE id = ?",
          day,
          numberOf(km),
          numberOf(minutes),
          textOf(kind) || "easy",
          textOf(note),
          Number(textOf(id))
        );

        return changes > 0
          ? { ok: true, error: "" }
          : { ok: false, error: `No run with id ${textOf(id)}.` };
      },
    },
    remove: {
      kind: "write",
      description: "Delete a run. Deleting cannot be undone.",
      params: { id: { type: "string" } },
      run: async ({ id }, app) => {
        const { changes } = await app.db.run(
          "DELETE FROM runs WHERE id = ?",
          Number(textOf(id))
        );

        return changes > 0
          ? { ok: true, error: "" }
          : { ok: false, error: `No run with id ${textOf(id)}.` };
      },
    },
    setUnit: {
      kind: "write",
      description: "Show distances in kilometres or miles.",
      params: { unit: { type: "enum", values: ["km", "mi"] } },
      run: async ({ unit }, app) => {
        await app.db.run(SET, "unit", textOf(unit) === "mi" ? "mi" : "km");

        return { ok: true, error: "" };
      },
    },
    setGoal: {
      kind: "write",
      description: "Set the weekly goal in kilometres; 0 for none.",
      params: { km: { type: "number" } },
      run: async ({ km }, app) => {
        const goal = Math.max(0, Math.min(1000, numberOf(km)));

        await app.db.run(SET, "goalKm", String(goal));

        return { ok: true, error: "" };
      },
    },
  },
} satisfies AppServer;
