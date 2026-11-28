// The rows' threads, split from chats.ts, which keeps the list of conversations: each row of an app that has been given
// a thread has one standing conversation, where the imp looks after that row alone. This file makes them, hands work to
// many at once and says how each stands; chats.ts keeps them out of Recent and out of an app's side chat.
import type { Conversation } from "@earendil-works/pi-durable";
import { type AppLabel, TOPIC } from "./chat.ts";
import type { Shared, Stored } from "./chats.ts";
import { inRow, type RowLabel, withAppContext } from "./origin.ts";

const report = (cause: unknown) => {
  console.error(`chat: a row's thread failed: ${String(cause)}`);
};

/** How a row's thread stands, as its row and the sidebar show it. */
type ThreadState = "working" | "ready" | "idle";

const stateOf = (working: boolean, unread: boolean): ThreadState => {
  if (working) {
    return "working";
  }

  return unread ? "ready" : "idle";
};

/** Every row's thread, with how it stands, the latest written in first. */
const listed = (list: readonly Stored[], working: ReadonlySet<string>) =>
  list
    .filter((c) => c.row !== undefined && !c.archived)
    .toSorted((a, b) => b.updated - a.updated)
    .map((c) => ({
      id: String(c.id),
      app: c.app ?? "",
      row: c.row ?? "",
      title: c.title,
      state: stateOf(working.has(String(c.id)), c.unread === true),
    }));

/**
 * The rows' threads: one standing conversation for each row of an app that has been given one, which the imp keeps
 * for that row alone. Work handed to several rows runs in all their threads at once, each in a conversation of its
 * own, so no row waits behind another; a thread whose handed work ended is ready until the person opens it.
 */
export async function rowThreads({
  options,
  index,
  save,
  conversation,
}: Shared) {
  const { harness, topics, context, agent } = options;

  const threadOf = (app: string, row: string) =>
    index.list.find((c) => c.app === app && c.row === row && !c.routine);

  /** A row's thread, made the first time the row is given one. */
  async function ensure(label: RowLabel & { readonly id: string }) {
    let kept = threadOf(label.id, label.row);

    if (!kept) {
      const made = await harness.createConversation(
        { ownership: { kind: "ownerless" }, agent: agent() },
        context
      );

      kept = {
        id: made.id,
        title: label.title,
        updated: Date.now(),
        app: label.id,
        row: label.row,
      };
      index.list.push(kept);
      save();
    }

    await conversation(kept.id);

    return kept;
  }

  /** Marks a thread ready once the work handed to it ends, unless the person is looking at it. */
  async function settle(kept: Stored, home: Conversation) {
    await home.waitForIdle(context);
    kept.unread = kept.id !== index.current;
    save();
    topics.changed(TOPIC);
  }

  // Every row's thread is watched from the start, so one still at work after a restart shows as working.
  await Promise.all(
    index.list
      .filter((c) => c.row !== undefined)
      .map(async (c) => await conversation(c.id))
  );

  return {
    /** What the person and the imp do with the threads, which chats.ts offers as its own. */
    calls: {
      /** Shows a row's thread, made if the row has none; opening it clears its ready mark. */
      openRow: async (label: RowLabel & { readonly id: string }) => {
        const kept = await ensure(label);

        kept.unread = false;
        index.current = kept.id;
        save();
        topics.changed(TOPIC);
      },
      /**
       * Hands one instruction to each row's thread, all at once; resolves once every thread took it, not when the work
       * ends. A thread marks itself ready when its work ends.
       */
      hand: async (
        app: { readonly id: string; readonly name: string },
        rows: readonly { readonly row: string; readonly title: string }[],
        instruction: string
      ) => {
        await Promise.all(
          rows.map(async ({ row, title }) => {
            const label = { id: app.id, app: app.name, row, title };
            const kept = await ensure(label);
            const home = await conversation(kept.id);

            kept.title = title;
            kept.updated = Date.now();
            kept.unread = false;
            save();
            await home.submit(
              {
                type: "input",
                content: inRow(instruction, label, true),
                whenBusy: "followUp",
              },
              context
            );

            // The work ends later; the thread is ready then, unless the person is looking at it.
            settle(kept, home).catch(report);
          })
        );
        topics.changed(TOPIC);
      },
    },
    /**
     * What the agent reads of what the person wrote in the open conversation: in a row's thread, the row it is about;
     * beside an app, that app.
     */
    said: (text: string, app: AppLabel | undefined) => {
      const open = index.list.find((c) => c.id === index.current);
      const rowApp = options.apps().find((a) => a.id === open?.app);

      return open?.row !== undefined && rowApp
        ? inRow(
            text,
            { app: rowApp.name, row: open.row, title: open.title },
            false
          )
        : withAppContext(text, app);
    },
    /** Every row's thread, with how it stands (the chat stream's `threads`, which the sidebar lists). */
    threads: (working: ReadonlySet<string>) => listed(index.list, working),
  };
}
