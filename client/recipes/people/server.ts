// People: the people the person keeps in touch with, how often they mean to, and each time they spoke. One read
// answers everything the screen shows; the screen works out who is due and sorts them itself.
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
    "CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', every INTEGER NOT NULL DEFAULT 30)",
    "CREATE TABLE talks (id INTEGER PRIMARY KEY, person INTEGER NOT NULL REFERENCES people (id) ON DELETE CASCADE, date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '')",
  ],
  operations: {
    people: {
      kind: "read",
      description:
        "Every person: their id, name, a line about them, how often the person means to be in touch (every N days), and each time they spoke (its id, date YYYY-MM-DD and note, newest first).",
      params: {},
      run: async (_args, app) => {
        const [people, talks] = await Promise.all([
          app.db.all<{
            id: number;
            name: string;
            about: string;
            every: number;
          }>("SELECT id, name, about, every FROM people ORDER BY name"),
          app.db.all<{
            id: number;
            person: number;
            date: string;
            note: string;
          }>(
            "SELECT id, person, date, note FROM talks ORDER BY date DESC, id DESC"
          ),
        ]);

        return people.map((person) => ({
          ...person,
          id: String(person.id),
          talks: talks.flatMap((talk) =>
            talk.person === person.id
              ? [{ id: String(talk.id), date: talk.date, note: talk.note }]
              : []
          ),
        }));
      },
    },
    add: {
      kind: "write",
      description: "Add a person to keep in touch with.",
      params: {
        name: { type: "string" },
        about: {
          type: "string",
          optional: true,
          description: "Who they are, such as Old colleague from Acme.",
        },
        every: {
          type: "integer",
          optional: true,
          description: "Be in touch every this many days; 30 unless said.",
        },
      },
      run: async ({ name, about, every }, app) => {
        if (!textOf(name)) {
          return { ok: false, error: "A person needs a name." };
        }

        await app.db.run(
          "INSERT INTO people (name, about, every) VALUES (?, ?, ?)",
          textOf(name),
          textOf(about),
          Math.max(1, Math.round(numberOf(every)) || 30)
        );

        return ok;
      },
    },
    talked: {
      kind: "write",
      description: "Record that the person spoke with someone, with a note.",
      params: {
        id: { type: "string", description: "The person's id." },
        date: { type: "string", description: "The day, as YYYY-MM-DD." },
        note: { type: "string", optional: true },
      },
      run: async ({ id, date, note }, app) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(textOf(date))) {
          return { ok: false, error: "A day is YYYY-MM-DD." };
        }

        const { changes } = await app.db.run(
          "INSERT INTO talks (person, date, note) SELECT id, ?, ? FROM people WHERE id = ?",
          textOf(date),
          textOf(note),
          Number(textOf(id))
        );

        return changes > 0
          ? ok
          : { ok: false, error: `No person with id ${textOf(id)}.` };
      },
    },
    setEvery: {
      kind: "write",
      description: "Change how often to be in touch with someone, in days.",
      params: { id: { type: "string" }, every: { type: "integer" } },
      run: async ({ id, every }, app) => {
        await app.db.run(
          "UPDATE people SET every = ? WHERE id = ?",
          Math.max(1, Math.round(numberOf(every))),
          Number(textOf(id))
        );

        return ok;
      },
    },
    remove: {
      kind: "write",
      description:
        "Delete a person and every note about them. Deleting cannot be undone.",
      params: { id: { type: "string" } },
      run: async ({ id }, app) => {
        await app.db.batch([
          {
            sql: "DELETE FROM talks WHERE person = ?",
            params: [Number(textOf(id))],
          },
          {
            sql: "DELETE FROM people WHERE id = ?",
            params: [Number(textOf(id))],
          },
        ]);

        return ok;
      },
    },
  },
} satisfies AppServer;
