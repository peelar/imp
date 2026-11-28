// Meetings, as the Mac app hands them over: it records and transcribes a meeting on the person's Mac, then sends the
// transcript (`chatMeeting`), and the imp takes it in a conversation of its own, named by the meeting and opened, whose
// first message shows the transcript without the line the host adds for the imp.
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, before, test } from "node:test";
import {
  call,
  dataDir,
  done,
  isRow,
  refused,
  rows,
  startTestHost,
  stopTestHost,
  until,
} from "./harness.ts";

before(async () => {
  await startTestHost();
  assert.deepEqual(await call("accountSignIn", []), done);
  await until("account", (answer) =>
    isRow(answer) && answer.status === "signedIn" ? answer : undefined
  );
});

after(async () => {
  await stopTestHost();
  rmSync(dataDir, { recursive: true, force: true });
});

const transcript =
  "[00:00] You: Let's go over the launch.\n[00:04] Them: I'll send the release notes by Friday.";

const about = { title: "Launch sync", when: "28 Nov 2026, 14:30", minutes: 12 };

test("a meeting's transcript opens a conversation of its own, named by the meeting", async () => {
  const before = await until("chat", (answer) =>
    isRow(answer) && answer.busy === false ? answer : undefined
  );

  assert.deepEqual(
    await call("chatMeeting", [{ ...about, transcript: "" }]),
    refused("That meeting's transcript is not one Imp reads.")
  );
  assert.deepEqual(await call("chatMeeting", [{ ...about, transcript }]), done);

  // The first turn waits for the computer, which a fresh test host starts.
  const meeting = await until(
    "chat",
    (answer) =>
      isRow(answer) &&
      answer.busy === false &&
      answer.current !== before.current &&
      rows(answer.messages).length >= 2
        ? answer
        : undefined,
    60_000
  );

  const [listed] = rows(meeting.conversations);

  assert.equal(listed?.title, "Launch sync");
  assert.equal(listed?.id, meeting.current);
  assert.deepEqual(
    rows(meeting.messages)
      .slice(0, 2)
      .map((m) => [m.role, m.text]),
    [
      ["user", transcript],
      ["assistant", "Hello from the test model."],
    ]
  );
});
