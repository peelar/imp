// The imp's computer in Imp's cloud (src/computer.ts): the daily running time it is held to (src/meter.ts), the owner's
// switch, and, with a real E2B_API_KEY and the files cloud/scripts/computer.ts puts in client/dist, a real E2B computer
// that runs the imp's command, then rests once the day's minute is used. CI runs those on the owner's E2B account.
import assert from "node:assert/strict";
import { test } from "node:test";
import { arr, compile, obj, str } from "@earendil-works/pi-schema";
import { duration, OFF_MESSAGE } from "../src/computer.ts";
import { leftMs, paused, running, settle } from "../src/meter.ts";
import {
  call,
  listening,
  liveUntil,
  model,
  RUN,
  signedIn,
  STOPPED,
} from "./cloud.ts";

const MINUTE = 60_000;
const NOON = Date.parse("2026-11-30T12:00:00Z");

test("a run counts until the computer pauses, and a new day starts from nothing", () => {
  const started = running(settle(undefined, NOON), NOON, NOON + 10 * MINUTE);

  // Five minutes in, the run so far counts, and it goes on.
  const fiveIn = settle(started, NOON + 5 * MINUTE);

  assert.equal(fiveIn.usedMs, 5 * MINUTE);
  assert.equal(fiveIn.until, NOON + 10 * MINUTE);

  // At ten minutes E2B pauses it: an alarm set for then reads exactly then, and finds the run over.
  assert.deepEqual(settle(fiveIn, NOON + 10 * MINUTE), {
    day: "2026-11-30",
    usedMs: 10 * MINUTE,
  });

  // E2B paused it at ten minutes, which counts however late the Imp looks.
  const later = settle(fiveIn, NOON + 60 * MINUTE);

  assert.deepEqual(later, { day: "2026-11-30", usedMs: 10 * MINUTE });
  assert.equal(leftMs(later, 30 * MINUTE), 20 * MINUTE);

  // Paused by the Imp after two minutes of a new run.
  const again = running(later, NOON + 61 * MINUTE, NOON + 71 * MINUTE);

  assert.equal(paused(again, NOON + 63 * MINUTE).usedMs, 12 * MINUTE);

  // The next day, only the part of a run after midnight counts.
  const lateRun = running(
    settle(undefined, Date.parse("2026-11-30T23:55:00Z")),
    Date.parse("2026-11-30T23:55:00Z"),
    Date.parse("2026-12-01T00:05:00Z")
  );

  assert.deepEqual(settle(lateRun, Date.parse("2026-12-01T09:00:00Z")), {
    day: "2026-12-01",
    usedMs: 5 * MINUTE,
  });
  assert.deepEqual(settle(later, Date.parse("2026-12-01T09:00:00Z")), {
    day: "2026-12-01",
    usedMs: 0,
  });
});

test("the allowance reads as words", () => {
  assert.equal(duration(120), "2 hours");
  assert.equal(duration(90), "1 hour 30 minutes");
  assert.equal(duration(1), "1 minute");
});

/** A person signed in with their own key, on the tests' stand-in model. */
async function withModel(id: string, email: string) {
  const person = await signedIn(id, email);
  const address = model.address();

  assert.ok(listening.check(address));
  await call(
    "accountUseKey",
    [`http://127.0.0.1:${String(address.port)}/v1`, "sk-test", "m"],
    person
  );

  return person;
}

/** The imp runs `command` on its computer; what it answers once the turn ends. */
async function run(person: Record<string, string>, command: string) {
  assert.deepEqual(await call("chatSend", [`${RUN}${command}`], person), {
    ok: true,
    error: "",
  });

  return await liveUntil(
    "chat",
    person,
    (answer) => answer.includes("Computer: ") && answer.includes('"busy":false')
  );
}

test("a person whose computer the owner switched off is told so, and the computer stays off", async () => {
  const person = await withModel("switched-off", STOPPED);

  assert.match(
    await run(person, "echo hello"),
    new RegExp(OFF_MESSAGE.slice(0, 40))
  );
  assert.match(
    await liveUntil("computer", person, () => true),
    /"status":"off"/
  );
});

const e2b = process.env.E2B_API_KEY;

test(
  "the imp runs a command on a real computer, which rests once the day's minute is used",
  // Each step waits for its own event, within its own bound.
  {
    skip:
      e2b === undefined && "needs E2B_API_KEY and cloud/scripts/computer.ts",
  },
  async () => {
    const id = `e2b-${String(Date.now())}`;
    const person = await withModel(id, `${id}@example.com`);

    try {
      const ran = await within(
        3 * MINUTE,
        run(person, "uname -s && pwd"),
        async () => await liveUntil("chat", person, () => true)
      );

      assert.match(ran, /Linux/);
      assert.match(ran, /\/home\/user\/workspace/);
      assert.match(
        await liveUntil("computer", person, () => true),
        /"status":"ready"/
      );

      // The allowance is one minute: E2B pauses the computer at its end, and the Imp's alarm counts it.
      assert.match(
        await within(
          2 * MINUTE,
          liveUntil("computer", person, (answer) =>
            answer.includes('"status":"resting"')
          ),
          async () => await liveUntil("computer", person, () => true)
        ),
        /"name":"Your imp's computer"/
      );
      assert.match(
        await within(
          MINUTE,
          run(person, "echo again"),
          async () => await liveUntil("chat", person, () => true)
        ),
        /used today's 1 minute/
      );
      assert.equal(await pausedWithin(id, MINUTE), "paused");
    } finally {
      await killSandbox(id);
    }
  }
);

/** `work`, or a failure that says what `seen` shows when it takes longer than `ms`. */
async function within<T>(
  ms: number,
  work: Promise<T>,
  seen: () => Promise<string>
): Promise<T> {
  const late = Symbol("late");

  const first = await Promise.race([
    work,
    new Promise<typeof late>((resolve) => {
      setTimeout(() => {
        resolve(late);
      }, ms).unref();
    }),
  ]);

  if (first === late) {
    throw new Error(
      `Still waiting after ${String(ms / 1000)} s: ${await seen()}`
    );
  }

  return first;
}

const sandboxes = compile(
  arr(obj({ sandboxID: str(), state: str() }, { open: true }))
);

/** The person's sandbox on the owner's E2B account, found by the key the cloud gives it. */
async function sandbox(id: string) {
  const query = new URLSearchParams({
    metadata: `machineKey=cloud:${id}`,
    state: "running,paused",
  });

  const response = await fetch(
    `https://api.e2b.app/v2/sandboxes?${query.toString()}`,
    {
      headers: { "X-API-Key": e2b ?? "" },
    }
  );

  const found = sandboxes.validate(await response.json());

  return found.ok ? found.value[0] : undefined;
}

const sandboxState = async (id: string) => (await sandbox(id))?.state;

/** The sandbox's state once E2B has paused it, which takes it some seconds, or the last one seen within `ms`. */
async function pausedWithin(id: string, ms: number) {
  const until = Date.now() + ms;
  let state = await sandboxState(id);

  // oxlint-disable-next-line landmines/no-unsignaled-poll -- E2B announces no pause, and the Imp's own pause runs in the background: E2B's API is asked again until it says paused.
  while (state !== "paused" && Date.now() < until) {
    // oxlint-disable-next-line no-await-in-loop -- a poll: each look follows the one that found it still pausing.
    await new Promise((resolve) => {
      setTimeout(resolve, 2000);
    });
    // oxlint-disable-next-line no-await-in-loop -- the next look of the poll.
    state = await sandboxState(id);
  }

  return state;
}

async function killSandbox(id: string) {
  const found = await sandbox(id);

  if (found) {
    await fetch(`https://api.e2b.app/sandboxes/${found.sandboxID}`, {
      method: "DELETE",
      headers: { "X-API-Key": e2b ?? "" },
    });
  }
}
