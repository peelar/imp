// The Todos app's screen. It reads `list` and writes `add`, `setDone`, `rename` and `remove`, the operations in
// server.ts, through the app kit.
import { startTransition, useState } from "react";
import {
  Button,
  Checkbox,
  Empty,
  FieldRow,
  IconButton,
  ListRow,
  Page,
  Progress,
  Row,
  Section,
  Stack,
  Text,
  TextField,
  plural,
  useRead,
  useWrite,
} from "@imp/app";

type Todo = { id: string; title: string; done: boolean };

/** A todo's check: ticking it marks the todo done, unticking it marks it open again. */
function DoneBox({ todo }: { todo: Todo }) {
  const setDone = useWrite("setDone");

  return (
    <Checkbox
      checked={todo.done}
      onChange={(done) => {
        startTransition(async () => {
          await setDone(todo.id, done);
        });
      }}
      label={todo.title}
      testId={`todo-done-${todo.id}`}
    />
  );
}

function TodoRow({ todo }: { todo: Todo }) {
  const rename = useWrite("rename");
  const remove = useWrite("remove");
  const [draft, setDraft] = useState<string | undefined>(undefined);

  const save = () => {
    const title = draft?.trim() ?? "";

    if (title) {
      startTransition(async () => {
        await rename(todo.id, title);
      });
      setDraft(undefined);
    }
  };

  if (draft !== undefined) {
    return (
      <ListRow>
        <DoneBox todo={todo} />
        <Stack grow>
          <TextField
            value={draft}
            onChange={setDraft}
            onSubmit={save}
            onCancel={() => {
              setDraft(undefined);
            }}
            label={`Rename ${todo.title}`}
            autoFocus
            testId={`todo-rename-${todo.id}`}
          />
        </Stack>
        <Button
          variant="primary"
          onPress={save}
          disabled={draft.trim() === ""}
          testId={`todo-rename-save-${todo.id}`}
        >
          Save
        </Button>
        <Button
          variant="quiet"
          onPress={() => {
            setDraft(undefined);
          }}
          testId={`todo-rename-cancel-${todo.id}`}
        >
          Cancel
        </Button>
      </ListRow>
    );
  }

  return (
    <ListRow
      actions={
        <>
          <IconButton
            icon="pencil"
            label={`Rename ${todo.title}`}
            onPress={() => {
              setDraft(todo.title);
            }}
            testId={`todo-edit-${todo.id}`}
          />
          <IconButton
            icon="delete"
            label={`Delete ${todo.title}`}
            onPress={() => {
              startTransition(async () => {
                await remove(todo.id);
              });
            }}
            testId={`todo-delete-${todo.id}`}
          />
        </>
      }
    >
      <DoneBox todo={todo} />
      <Text
        role="lead"
        tone={todo.done ? "muted" : "strong"}
        strike={todo.done}
        testId={`todo-${todo.id}`}
      >
        {todo.title}
      </Text>
    </ListRow>
  );
}

export default function Todos() {
  const list = useRead<Todo[]>("list") ?? [];
  const add = useWrite("add");
  const [draft, setDraft] = useState("");
  const open = list.filter((todo) => !todo.done);
  const done = list.filter((todo) => todo.done);

  const submit = () => {
    const title = draft.trim();

    if (title) {
      startTransition(async () => {
        await add(title);
      });
      setDraft("");
    }
  };

  return (
    <Page gap="lg">
      <Stack gap="ms">
        <Row justify="between" align="baseline">
          <Text role="title" level={1} testId="todos-left">
            {`${plural(open.length, "todo")} left`}
          </Text>
          <Text role="label" tone="muted">{`${done.length} done`}</Text>
        </Row>
        <Progress
          value={list.length === 0 ? 0 : done.length / list.length}
          label="Done"
        />
      </Stack>
      <FieldRow>
        <TextField
          value={draft}
          onChange={setDraft}
          onSubmit={submit}
          label="New todo"
          placeholder="Add a todo"
          testId="todo-draft"
        />
        <Button
          variant="primary"
          onPress={submit}
          disabled={draft.trim() === ""}
          testId="todo-add"
        >
          Add
        </Button>
      </FieldRow>
      {open.length > 0 && (
        <Section title="Open" testId="todos-open">
          {open.map((todo) => (
            <TodoRow key={todo.id} todo={todo} />
          ))}
        </Section>
      )}
      {done.length > 0 && (
        <Section title="Completed">
          {done.map((todo) => (
            <TodoRow key={todo.id} todo={todo} />
          ))}
        </Section>
      )}
      {list.length === 0 && (
        <Empty title="Nothing to do" art="todos" testId="todos-empty">
          Add a todo above, or ask your imp in Chat.
        </Empty>
      )}
    </Page>
  );
}
