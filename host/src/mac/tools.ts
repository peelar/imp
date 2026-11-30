// The agent's side of the person's Mac: the prompt section that names the folders they shared and says when to work
// there, and the tools that list, read, write, move, make and trash in them. Every tool sends the Mac a request
// (requests.ts) and waits for its answer. Nothing the person had is lost: trash moves an item to the Mac's Trash, and
// write and move never replace an item that is already there.
import {
  defineExtension,
  defineTool,
  section,
} from "@earendil-works/pi-durable";
import {
  arr,
  compile,
  num,
  obj,
  str,
  union,
  lit,
} from "@earendil-works/pi-schema";
import { folderOf, type MacFolder } from "./folders.ts";
import type { MacOp, MacRequests, MacValue } from "./requests.ts";

const text = (value: string) => ({
  output: [{ type: "text" as const, text: value }],
});

const why = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

const listed = compile(
  obj({
    entries: arr(
      obj({
        name: str(),
        kind: union([lit("file"), lit("folder")]),
        size: num(),
        modified: str(),
      })
    ),
  })
);

const read = compile(obj({ text: str() }));

const placed = compile(obj({ path: str() }));

const ABOUT = `The person's Mac is their own computer, where their files are. You work on it only in the folders they shared with you, with the Mac tools, and only when the task is about something in them. Everything else you do on your own computer. Say in the chat where you worked ("in your Downloads folder"). Nothing the person had may be lost: trash_on_mac moves an item to the Mac's Trash, and write_on_mac and move_on_mac never replace an item that is already there, so choose another name or ask the person. A file you read is sent to you, as a message would be. When the Mac does not answer, tell the person the Imp app needs to be open on their Mac.`;

function prompt(folders: () => readonly MacFolder[]) {
  const shared = folders();

  if (shared.length === 0) {
    return `${ABOUT} The person has shared no folders on their Mac with you yet; they share one in the Imp app on their Mac, under Settings, Your Mac.`;
  }

  const lines = shared.map((folder) => `- ${folder.name}: ${folder.path}`);

  return `${ABOUT} The folders they shared:\n${lines.join("\n")}`;
}

type Check = "in" | "under";

/** Why the imp may not use `at` (`in` a shared folder, or `under` one, never the folder itself); "" when it may. */
function refusal(folders: readonly MacFolder[], at: string, check: Check) {
  const folder = folderOf(folders, at);

  if (!folder) {
    return `${at} is not in a folder the person shared with you. Give a full path inside one of them.`;
  }

  return check === "under" && folder.path === at
    ? `${at} is the shared folder itself; work inside it.`
    : "";
}

function size(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  return bytes < 1024 * 1024
    ? `${Math.round(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** What the imp reads of the Mac's answer to a request. */
function said(op: MacOp, value: MacValue): string {
  if (op === "list") {
    if (!listed.check(value)) {
      return "Your Mac answered something Imp does not read.";
    }

    const lines = value.entries.map((entry) =>
      entry.kind === "folder"
        ? `- ${entry.name}/`
        : `- ${entry.name} (${size(entry.size)}, modified ${entry.modified})`
    );

    return lines.length > 0 ? lines.join("\n") : "The folder is empty.";
  }

  if (op === "read") {
    return read.check(value)
      ? value.text
      : "Your Mac answered something Imp does not read.";
  }

  if (!placed.check(value)) {
    return "Your Mac answered something Imp does not read.";
  }

  const done = {
    write: `Wrote ${value.path}.`,
    move: `Moved it to ${value.path}.`,
    folder: `Made ${value.path}.`,
    trash: `Moved ${value.path} to the Trash.`,
  } as const;

  return done[op];
}

const PATH = str({ description: "The full path on the person's Mac." });

export function macExtension(
  requests: MacRequests,
  folders: () => readonly MacFolder[]
) {
  /** Checks each path, then sends the request and answers what the Mac did. */
  const run = async (
    op: MacOp,
    paths: readonly (readonly [string, Check])[],
    fields: { path: string; to?: string; text?: string }
  ) => {
    const shared = folders();

    if (shared.length === 0) {
      return text(
        "The person has shared no folders on their Mac with you. Ask them to share one in the Imp app on their Mac, under Settings, Your Mac."
      );
    }

    const refused = paths
      .map(([at, check]) => refusal(shared, at, check))
      .find(Boolean);

    if (refused) {
      return text(refused);
    }

    try {
      return text(said(op, await requests.ask(op, fields)));
    } catch (error) {
      return text(why(error));
    }
  };

  return defineExtension({
    name: "mac",
    sections: [section("mac", () => prompt(folders))],
    tools: [
      defineTool({
        name: "list_on_mac",
        description:
          "List what is in a folder on the person's Mac, inside a folder they shared with you.",
        parameters: obj({ path: PATH }),
        execute: async ({ path }) =>
          await run("list", [[path, "in"]], { path }),
      }),
      defineTool({
        name: "read_on_mac",
        description:
          "Read a text file on the person's Mac, inside a folder they shared with you.",
        parameters: obj({ path: PATH }),
        execute: async ({ path }) =>
          await run("read", [[path, "in"]], { path }),
      }),
      defineTool({
        name: "write_on_mac",
        description:
          "Write a new text file on the person's Mac, inside a folder they shared with you. It never replaces a file that is there.",
        parameters: obj({
          path: PATH,
          text: str({ description: "What the file holds." }),
        }),
        execute: async ({ path, text: content }) =>
          await run("write", [[path, "under"]], { path, text: content }),
      }),
      defineTool({
        name: "move_on_mac",
        description:
          "Move or rename a file or folder on the person's Mac, within the folders they shared with you. It never replaces an item that is there.",
        parameters: obj({
          path: PATH,
          to: str({ description: "The full path it moves to." }),
        }),
        execute: async ({ path, to }) =>
          await run(
            "move",
            [
              [path, "under"],
              [to, "under"],
            ],
            { path, to }
          ),
      }),
      defineTool({
        name: "make_folder_on_mac",
        description:
          "Make a new folder on the person's Mac, inside a folder they shared with you.",
        parameters: obj({ path: PATH }),
        execute: async ({ path }) =>
          await run("folder", [[path, "under"]], { path }),
      }),
      defineTool({
        name: "trash_on_mac",
        description:
          "Move a file or folder on the person's Mac to its Trash, inside a folder they shared with you. The person can put it back from the Trash.",
        parameters: obj({ path: PATH }),
        execute: async ({ path }) =>
          await run("trash", [[path, "under"]], { path }),
      }),
    ],
  });
}
