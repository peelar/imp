// The person's Mac: the folders on it they shared with the imp, and the requests the imp sends it to work in them.
// The Mac app does the work; this context keeps what the imp and the shell need of it. It keeps nothing on disk, so a
// self-hosted host and a person's Imp in the cloud open it the same way.
import { type Answer, ok, refused, type Topics } from "../live/live.ts";
import { type MacFolder, unusable } from "./folders.ts";
import { type MacReply, macRequests } from "./requests.ts";
import { macExtension } from "./tools.ts";

export { macCalls } from "./shell.ts";

export type { MacFolder } from "./folders.ts";

/** The topic of what the shell shows of the Mac: its folders and the requests waiting for it. */
export const TOPIC = "mac";

export type Mac = ReturnType<typeof openMac>;

export function openMac(topics: Topics) {
  let folders: readonly MacFolder[] = [];

  const changed = () => {
    topics.changed(TOPIC);
  };

  const requests = macRequests(changed);

  return {
    /** What the shell shows: the folders the Mac reported, and the requests waiting for it. */
    state: (): Answer => ({
      folders: [...folders],
      requests: requests.list(),
    }),
    /** The imp's prompt section and tools. */
    extension: macExtension(requests, () => folders),
    /** The folders the Mac app reports, replacing the ones it reported before. */
    report(next: readonly MacFolder[]) {
      const bad = unusable(next);

      if (bad) {
        return refused(`${bad.path} is not a folder Imp can use.`);
      }

      folders = next;
      changed();

      return ok;
    },
    /** The Mac's answer to a request; false when none waits under `id`. */
    answered: (id: string, reply: MacReply) => requests.answered(id, reply),
    close: () => {
      requests.close();
    },
  };
}
