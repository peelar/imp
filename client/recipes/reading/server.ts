// Reading: books the person wants to read, is reading and has read, with their progress, rating and the day they
// finished. One read answers everything the screen shows; the screen sorts the shelves and counts the year itself.
import type { AppServer, Json } from "../../../sdk/app.ts";

const SHELVES = ["want", "reading", "read"] as const;

/** The host checks every call against `params` first, so an argument declared a string is one. */
const isText = (value: Json | undefined): value is string =>
  typeof value === "string";

const isNumber = (value: Json | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const textOf = (value: Json | undefined) => (isText(value) ? value.trim() : "");
const numberOf = (value: Json | undefined) => (isNumber(value) ? value : 0);

const ok = { ok: true, error: "" };

/** A write that changed no row: there is no such book. */
const changed = (changes: number, id: string) =>
  changes > 0 ? ok : { ok: false, error: `No book with id ${id}.` };

export default {
  schema: [
    "CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', pages INTEGER NOT NULL DEFAULT 0, page INTEGER NOT NULL DEFAULT 0, shelf TEXT NOT NULL DEFAULT 'want', rating INTEGER NOT NULL DEFAULT 0, finished TEXT NOT NULL DEFAULT '', added TEXT NOT NULL)",
  ],
  operations: {
    books: {
      kind: "read",
      description:
        'Every book: its id, title, author, pages, the page the person is on, its shelf (want, reading or read), its rating (0 for none, else 1 to 5), the day they finished it (YYYY-MM-DD, or "") and the day it was added.',
      params: {},
      run: async (_args, app) => {
        const rows = await app.db.all<{
          id: number;
          title: string;
          author: string;
          pages: number;
          page: number;
          shelf: string;
          rating: number;
          finished: string;
          added: string;
        }>(
          "SELECT id, title, author, pages, page, shelf, rating, finished, added FROM books ORDER BY added DESC, id DESC"
        );

        return rows.map((row) => ({ ...row, id: String(row.id) }));
      },
    },
    add: {
      kind: "write",
      description: "Add a book to a shelf.",
      params: {
        title: { type: "string" },
        author: { type: "string", optional: true },
        pages: { type: "integer", optional: true },
        shelf: { type: "enum", values: SHELVES, optional: true },
        today: { type: "string", description: "Today, as YYYY-MM-DD." },
      },
      run: async ({ title, author, pages, shelf, today }, app) => {
        const name = textOf(title);

        if (!name) {
          return { ok: false, error: "A book needs a title." };
        }

        await app.db.run(
          "INSERT INTO books (title, author, pages, shelf, added) VALUES (?, ?, ?, ?, ?)",
          name,
          textOf(author),
          Math.max(0, Math.round(numberOf(pages))),
          textOf(shelf) || "want",
          textOf(today)
        );

        return ok;
      },
    },
    move: {
      kind: "write",
      description:
        "Move a book to another shelf. Moving it to read records the day it was finished and puts it on its last page.",
      params: {
        id: { type: "string" },
        shelf: { type: "enum", values: SHELVES },
        today: { type: "string", description: "Today, as YYYY-MM-DD." },
      },
      run: async ({ id, shelf, today }, app) => {
        const read = textOf(shelf) === "read";

        const { changes } = await app.db.run(
          "UPDATE books SET shelf = ?, finished = ?, page = CASE WHEN ? THEN pages ELSE page END WHERE id = ?",
          textOf(shelf),
          read ? textOf(today) : "",
          read ? 1 : 0,
          Number(textOf(id))
        );

        return changed(changes, textOf(id));
      },
    },
    setPage: {
      kind: "write",
      description: "Record the page the person has reached in a book.",
      params: { id: { type: "string" }, page: { type: "integer" } },
      run: async ({ id, page }, app) => {
        const { changes } = await app.db.run(
          "UPDATE books SET page = MIN(MAX(?, 0), CASE WHEN pages > 0 THEN pages ELSE ? END) WHERE id = ?",
          Math.round(numberOf(page)),
          Math.round(numberOf(page)),
          Number(textOf(id))
        );

        return changed(changes, textOf(id));
      },
    },
    rate: {
      kind: "write",
      description: "Rate a book from 1 to 5 stars; 0 clears the rating.",
      params: { id: { type: "string" }, rating: { type: "integer" } },
      run: async ({ id, rating }, app) => {
        const { changes } = await app.db.run(
          "UPDATE books SET rating = ? WHERE id = ?",
          Math.max(0, Math.min(5, Math.round(numberOf(rating)))),
          Number(textOf(id))
        );

        return changed(changes, textOf(id));
      },
    },
    remove: {
      kind: "write",
      description: "Delete a book. Deleting cannot be undone.",
      params: { id: { type: "string" } },
      run: async ({ id }, app) => {
        const { changes } = await app.db.run(
          "DELETE FROM books WHERE id = ?",
          Number(textOf(id))
        );

        return changed(changes, textOf(id));
      },
    },
  },
} satisfies AppServer;
