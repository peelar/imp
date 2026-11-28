// The agent's side of the rows' threads: a tool that hands one instruction to many rows of an app at once, each row's
// thread doing it in parallel (chats.ts, `hand`), and the prompt section that says when to use it.
import {
  defineExtension,
  defineTool,
  section,
} from "@earendil-works/pi-durable";
import { arr, obj, str } from "@earendil-works/pi-schema";
import type { AppLabel } from "./chat.ts";
import type { Chats } from "./chats.ts";

const text = (value: string) => ({
  output: [{ type: "text" as const, text: value }],
});

const ABOUT = `Each row of an app (an account, a pull request, a candidate: one thing the person looks after) can have a thread of its own, where an imp looks after that row alone and keeps what it learned. When the person asks for the same work on several rows ("check each of these accounts", "draft a reply on every PR waiting for me"), read the rows with run_action, then hand the work to them with hand_to_rows instead of doing it yourself one row after another: every row's thread does it at once, and the person sees each row's thread working, then ready, in the sidebar. Write the instruction so it stands on its own for a single row.`;

export function threadsExtension(
  chats: Pick<Chats, "hand">,
  apps: () => readonly AppLabel[]
) {
  return defineExtension({
    name: "threads",
    sections: [section("threads", () => ABOUT)],
    tools: [
      defineTool({
        name: "hand_to_rows",
        description:
          "Hand one instruction to each of several rows of an app: each row's own thread does it, all at the same time. Answers once every thread has taken it; the work goes on there.",
        parameters: obj({
          app: str({ description: 'The app\'s id, such as "github".' }),
          rows: arr(
            obj({
              row: str({
                description:
                  "The row's id in the app, as its operations name it.",
              }),
              title: str({
                description:
                  'What the person calls the row, such as "Northwind Labs".',
              }),
            }),
            { minItems: 1, maxItems: 30 }
          ),
          instruction: str({
            description: "What each row's thread does, written for one row.",
          }),
        }),
        execute: async ({ app, rows, instruction }) => {
          const found = apps().find((a) => a.id === app);

          if (!found) {
            return text(`There is no app ${app}.`);
          }

          if (!instruction.trim()) {
            return text("Give the rows an instruction.");
          }

          await chats.hand(found, rows, instruction.trim());

          return text(
            `Handed to ${rows.length} ${rows.length === 1 ? "row" : "rows"} of ${found.name}. Each works in its own thread now; tell the person in a sentence that they can follow them under Threads in the sidebar.`
          );
        },
      }),
    ],
  });
}
