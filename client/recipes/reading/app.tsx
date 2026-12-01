// Reading: the answer first (what the person is reading now, with how far along, and how many books this year), then
// the shelves as tabs: reading, want to read, read. The one main action, Add a book, opens a Sheet; a book's Menu moves
// it between shelves, rates it or deletes it.
import { startTransition, useState } from "react";
import { format, parseISO } from "date-fns";
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Grid,
  Header,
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
  Tabs,
  Text,
  TextField,
  plural,
  useRead,
  useToday,
  useWrite,
} from "@imp/app";

type Shelf = "want" | "reading" | "read";

type Book = {
  id: string;
  title: string;
  author: string;
  pages: number;
  page: number;
  shelf: Shelf;
  rating: number;
  finished: string;
  added: string;
};

const SHELF_NAMES: Readonly<Record<Shelf, string>> = {
  reading: "Reading",
  want: "Want to read",
  read: "Read",
};

const SHELVES: readonly Shelf[] = ["reading", "want", "read"];

/** "★★★☆☆" for a rating of 3; "" for none. */
const stars = (rating: number) =>
  rating > 0 ? "★".repeat(rating) + "☆".repeat(5 - rating) : "";

/** How far through a book is, from 0 to 1. */
const progress = (book: Book) =>
  book.pages > 0 ? Math.min(1, book.page / book.pages) : 0;

/** Runs a write without waiting on it: the list shows whether it took. */
const press = (write: () => Promise<{ ok: boolean }>) => () => {
  startTransition(async () => {
    await write();
  });
};

/** The Sheet that adds a book. */
function AddSheet({ onClose }: { onClose: () => void }) {
  const add = useWrite("add");
  const today = useToday();
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState("");
  const [shelf, setShelf] = useState<string>("want");
  const [error, setError] = useState("");

  const save = async () => {
    const reply = await add(title, author, Number(pages) || 0, shelf, today);

    if (reply.ok) {
      onClose();
    } else {
      setError(reply.error);
    }
  };

  return (
    <Sheet
      open
      title="Add a book"
      onClose={onClose}
      testId="reading-sheet"
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={() => {
              save().catch(() => {
                setError("The book was not added. Try again.");
              });
            }}
            disabled={!title.trim()}
            testId="reading-save"
          >
            Add
          </Button>
        </>
      }
    >
      <Stack gap="md">
        <Field label="Title" error={error}>
          <TextField
            value={title}
            onChange={setTitle}
            label="Title"
            autoFocus
          />
        </Field>
        <Field label="Author">
          <TextField value={author} onChange={setAuthor} label="Author" />
        </Field>
        <Row gap="md" align="start">
          <Field label="Pages">
            <TextField
              type="number"
              value={pages}
              onChange={setPages}
              label="Pages"
            />
          </Field>
          <Field label="Shelf">
            <Select
              value={shelf}
              options={SHELVES.map((value) => ({
                value,
                label: SHELF_NAMES[value],
              }))}
              onChange={setShelf}
              label="Shelf"
            />
          </Field>
        </Row>
      </Stack>
    </Sheet>
  );
}

/** A book's card: its title and author, how far along or its rating, and its Menu. */
function BookCard({ book }: { book: Book }) {
  const move = useWrite("move");
  const rate = useWrite("rate");
  const setPage = useWrite("setPage");
  const remove = useWrite("remove");
  const today = useToday();

  const items = [
    ...SHELVES.flatMap((shelf) =>
      shelf === book.shelf
        ? []
        : [
            {
              label: `Move to ${SHELF_NAMES[shelf]}`,
              onPress: press(async () => await move(book.id, shelf, today)),
            },
          ]
    ),
    ...(book.shelf === "reading" && book.pages > 0
      ? [
          {
            label: "Read 25 more pages",
            onPress: press(async () => await setPage(book.id, book.page + 25)),
          },
        ]
      : []),
    ...(book.shelf === "read"
      ? [1, 2, 3, 4, 5].map((rating) => ({
          label: stars(rating),
          checked: book.rating === rating,
          onPress: press(async () => await rate(book.id, rating)),
        }))
      : []),
    {
      label: "Delete",
      tone: "danger" as const,
      onPress: press(async () => await remove(book.id)),
    },
  ];

  return (
    <Card
      title={book.title}
      aside={<Menu items={items} label={`${book.title} options`} />}
      testId={`book-${book.id}`}
    >
      <Stack gap="sm">
        <Text tone="muted">{book.author || "Unknown author"}</Text>
        {book.shelf === "reading" && book.pages > 0 && (
          <Stack gap="xs">
            <Progress
              value={progress(book)}
              label={`Page ${String(book.page)} of ${String(book.pages)}`}
            />
            <Text role="label" tone="muted">
              {`Page ${String(book.page)} of ${String(book.pages)}`}
            </Text>
          </Stack>
        )}
        {book.shelf === "read" && (
          <Row justify="between">
            <Text role="small" tone="accent">
              {stars(book.rating) || "Not rated"}
            </Text>
            {book.finished && (
              <Text role="label" tone="muted">
                {format(parseISO(book.finished), "d MMM yyyy")}
              </Text>
            )}
          </Row>
        )}
        {book.shelf === "want" && book.pages > 0 && (
          <Badge>{`${String(book.pages)} pages`}</Badge>
        )}
      </Stack>
    </Card>
  );
}

/** What the person is reading, and how the year's going. */
function Summary({ books }: { books: readonly Book[] }) {
  const year = useToday().slice(0, 4);
  const reading = books.filter((book) => book.shelf === "reading");

  const done = books.filter(
    (book) => book.shelf === "read" && book.finished.startsWith(year)
  );

  let pages = 0;

  for (const book of done) {
    pages += book.pages;
  }

  return (
    <Stats>
      <Stat label="Reading now" value={reading.length} testId="reading-now" />
      <Stat
        label={`Read in ${year}`}
        value={done.length}
        detail={pages > 0 ? `${pages.toLocaleString()} pages` : undefined}
        tone="accent"
      />
      <Stat
        label="Want to read"
        value={books.filter((book) => book.shelf === "want").length}
        tone="muted"
      />
    </Stats>
  );
}

export default function Reading() {
  const books = useRead<Book[]>("books");
  const [shelf, setShelf] = useState<string>("reading");
  const [adding, setAdding] = useState(false);
  const all = books ?? [];
  const shown = all.filter((book) => book.shelf === shelf);

  return (
    <Page gap="xl" width="wide">
      <Header
        title="Reading"
        subtitle="What you're reading, what's next and what you thought"
        actions={
          <Button
            variant="primary"
            onPress={() => {
              setAdding(true);
            }}
            testId="reading-add"
          >
            Add a book
          </Button>
        }
      />
      {books && all.length === 0 && (
        <Empty title="No books yet" testId="reading-empty">
          Add the book you’re reading now, or ask your imp to add a list.
        </Empty>
      )}
      {all.length > 0 && (
        <>
          <Summary books={all} />
          <Section title="Shelves" aside={plural(shown.length, "book")}>
            <Stack gap="lg">
              <Tabs
                value={shelf}
                tabs={SHELVES.map((id) => ({
                  id,
                  label: SHELF_NAMES[id],
                  count: all.filter((book) => book.shelf === id).length,
                }))}
                onChange={setShelf}
                label="Shelves"
              />
              {shown.length > 0 ? (
                <Grid min="md">
                  {shown.map((book) => (
                    <BookCard key={book.id} book={book} />
                  ))}
                </Grid>
              ) : (
                <Text tone="muted">Nothing on this shelf.</Text>
              )}
            </Stack>
          </Section>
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
