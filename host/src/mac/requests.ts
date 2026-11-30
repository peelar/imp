// The requests the imp sends the person's Mac, and their answers. The host cannot reach into the Mac: the Mac app reads
// the waiting requests on the account stream it already keeps open, does each one, and answers it with `macAnswer`.
// A request the Mac does not answer in time fails, so a closed app or a sleeping Mac never holds the imp's turn.
import { randomUUID } from "node:crypto";
import {
  arr,
  lit,
  nul,
  num,
  obj,
  type Static,
  str,
  union,
} from "@earendil-works/pi-schema";

/** What the imp can ask the Mac to do, in a folder the person shared with it. */
export type MacOp = "list" | "read" | "write" | "move" | "folder" | "trash";

export type MacRequest = {
  readonly id: string;
  readonly op: MacOp;
  readonly path: string;
  /** Where `move` puts the item. */
  readonly to: string;
  /** The text `write` puts in a new file. */
  readonly text: string;
};

const entry = obj({
  name: str(),
  kind: union([lit("file"), lit("folder")]),
  size: num(),
  modified: str(),
});

/** What the Mac answers a request: a folder's entries (`list`), a file's text (`read`), or where an item is now. */
export const macValue = union([
  obj({ entries: arr(entry) }),
  obj({ text: str() }),
  obj({ path: str() }),
  nul(),
]);

export type MacValue = Static<typeof macValue>;

/** The Mac's answer to one request: what it did, or why not. */
export type MacReply = {
  readonly ok: boolean;
  readonly error: string;
  readonly value: MacValue;
};

/** How long the Mac has to answer a request, from the moment the imp sends it. */
const MAC_TIMEOUT_MS = 30_000;

type Waiting = {
  readonly request: MacRequest;
  readonly answer: PromiseWithResolvers<MacValue>;
  readonly timer: ReturnType<typeof setTimeout>;
};

/** The requests the Mac has not answered yet; `changed` tells the open views that the list changed. */
export function macRequests(changed: () => void) {
  const waiting = new Map<string, Waiting>();

  /** Stops waiting for a request, and answers how to settle it; undefined when it no longer waits. */
  const settle = (id: string) => {
    const found = waiting.get(id);

    if (found) {
      waiting.delete(id);
      clearTimeout(found.timer);
      changed();
    }

    return found?.answer;
  };

  return {
    /** The requests waiting for the Mac, oldest first. */
    list: (): MacRequest[] => [...waiting.values()].map((w) => w.request),
    /** Sends the Mac a request, and answers what the Mac answers; fails when it does not answer in time. */
    async ask(
      op: MacOp,
      fields: { path: string; to?: string; text?: string }
    ): Promise<MacValue> {
      const request: MacRequest = {
        id: randomUUID(),
        op,
        path: fields.path,
        to: fields.to ?? "",
        text: fields.text ?? "",
      };

      const answer = Promise.withResolvers<MacValue>();

      const timer = setTimeout(() => {
        settle(request.id)?.reject(
          new Error(
            "Your Mac did not answer: the Imp app may be closed there, or the Mac asleep."
          )
        );
      }, MAC_TIMEOUT_MS);

      waiting.set(request.id, { request, answer, timer });
      changed();

      return await answer.promise;
    },
    /** The Mac's answer to a request; false when no request waits under that id, such as one that timed out. */
    answered(id: string, reply: MacReply): boolean {
      const answer = settle(id);

      if (!answer) {
        return false;
      }

      if (reply.ok) {
        answer.resolve(reply.value);
      } else {
        answer.reject(new Error(reply.error || "Your Mac could not do that."));
      }

      return true;
    },
    /** Fails every waiting request, as when the host stops. */
    close() {
      for (const id of waiting.keys()) {
        settle(id)?.reject(new Error("Imp stopped."));
      }
    },
  };
}

export type MacRequests = ReturnType<typeof macRequests>;
