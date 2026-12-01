// Collection: the things the person collects (records, wines, plants, games), each with its name, who made it, its
// year, a group, a rating, a note and whether it is wanted rather than owned. One read answers everything the screen
// shows; the screen filters, groups and searches itself.
import type { AppServer, Json } from "../../../sdk/app.ts";

/** The host checks every call against `params` first, so an argument declared a string is one. */
const isText = (value: Json | undefined): value is string =>
  typeof value === "string";

const isNumber = (value: Json | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const textOf = (value: Json | undefined) => (isText(value) ? value.trim() : "");
const numberOf = (value: Json | undefined) => (isNumber(value) ? value : 0);

const ok = { ok: true, error: "" };

/** An item's fields, as `add` and `update` take them. */
const item = {
  name: { type: "string" },
  maker: {
    type: "string",
    optional: true,
    description: "Who made it: the artist, the winery, the studio.",
  },
  year: { type: "integer", optional: true, description: "0 for unknown." },
  group: {
    type: "string",
    optional: true,
    description: "Such as a genre, a region or a room.",
  },
  rating: { type: "integer", optional: true, description: "0 to 5." },
  note: { type: "string", optional: true },
  wanted: {
    type: "boolean",
    optional: true,
    description: "On the wish list rather than owned.",
  },
} as const;

/** An item's fields as the database keeps them, in the order of `item`. */
const values = (args: Readonly<Record<string, Json>>) => [
  textOf(args.name),
  textOf(args.maker),
  Math.max(0, Math.round(numberOf(args.year))),
  textOf(args.group),
  Math.max(0, Math.min(5, Math.round(numberOf(args.rating)))),
  textOf(args.note),
  args.wanted === true ? 1 : 0,
];

export default {
  schema: [
    "CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL, maker TEXT NOT NULL DEFAULT '', year INTEGER NOT NULL DEFAULT 0, grouping TEXT NOT NULL DEFAULT '', rating INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', wanted INTEGER NOT NULL DEFAULT 0)",
  ],
  operations: {
    items: {
      kind: "read",
      description:
        "Every item, by name: its id, name, maker, year (0 for unknown), group, rating (0 to 5), note and whether it is wanted rather than owned.",
      params: {},
      run: async (_args, app) => {
        const rows = await app.db.all<{
          id: number;
          name: string;
          maker: string;
          year: number;
          grouping: string;
          rating: number;
          note: string;
          wanted: number;
        }>(
          "SELECT id, name, maker, year, grouping, rating, note, wanted FROM items ORDER BY name COLLATE NOCASE"
        );

        return rows.map(({ grouping, wanted, ...row }) => ({
          ...row,
          id: String(row.id),
          group: grouping,
          wanted: wanted === 1,
        }));
      },
    },
    add: {
      kind: "write",
      description: "Add an item to the collection, or to the wish list.",
      params: item,
      run: async (args, app) => {
        if (!textOf(args.name)) {
          return { ok: false, error: "An item needs a name." };
        }

        await app.db.run(
          "INSERT INTO items (name, maker, year, grouping, rating, note, wanted) VALUES (?, ?, ?, ?, ?, ?, ?)",
          ...values(args)
        );

        return ok;
      },
    },
    update: {
      kind: "write",
      description:
        "Change an item, such as moving it from the wish list to the collection.",
      params: { id: { type: "string" }, ...item },
      run: async (args, app) => {
        if (!textOf(args.name)) {
          return { ok: false, error: "An item needs a name." };
        }

        const { changes } = await app.db.run(
          "UPDATE items SET name = ?, maker = ?, year = ?, grouping = ?, rating = ?, note = ?, wanted = ? WHERE id = ?",
          ...values(args),
          Number(textOf(args.id))
        );

        return changes > 0
          ? ok
          : { ok: false, error: `No item with id ${textOf(args.id)}.` };
      },
    },
    remove: {
      kind: "write",
      description: "Delete an item. Deleting cannot be undone.",
      params: { id: { type: "string" } },
      run: async ({ id }, app) => {
        const { changes } = await app.db.run(
          "DELETE FROM items WHERE id = ?",
          Number(textOf(id))
        );

        return changes > 0
          ? ok
          : { ok: false, error: `No item with id ${textOf(id)}.` };
      },
    },
  },
} satisfies AppServer;
