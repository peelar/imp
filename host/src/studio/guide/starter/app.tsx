// A new app's screen: it reads `notes` and writes `addNote`, the operations in server.ts.
import { useState } from "react";
import {
  Button,
  Empty,
  FieldRow,
  ListRow,
  Page,
  Text,
  TextField,
  useRead,
  useWrite,
} from "@imp/app";

type Note = { id: string; text: string };

export default function Notes() {
  const notes = useRead<Note[]>("notes") ?? [];
  const addNote = useWrite("addNote");
  const [draft, setDraft] = useState("");

  const add = () => {
    if (draft.trim()) {
      void addNote(draft.trim());
      setDraft("");
    }
  };

  return (
    <Page>
      <FieldRow>
        <TextField
          value={draft}
          onChange={setDraft}
          onSubmit={add}
          label="New note"
          placeholder="Write a note"
        />
        <Button
          variant="primary"
          onPress={add}
          disabled={draft.trim() === ""}
          testId="note-add"
        >
          Add
        </Button>
      </FieldRow>
      <div>
        {notes.map((note) => (
          <ListRow key={note.id}>
            <Text role="lead">{note.text}</Text>
          </ListRow>
        ))}
      </div>
      {notes.length === 0 && <Empty title="No notes yet" />}
    </Page>
  );
}
