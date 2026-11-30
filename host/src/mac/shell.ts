// The Mac app's side of the person's Mac: it reports the folders the person shared (`macFolders`), and answers each
// request the imp sent it (`macAnswer`). Settings on the Mac adds and removes the folders; the host only hears the list.
import { arr, bool, compile, obj, str, tuple } from "@earendil-works/pi-schema";
import { type Calls, ok, refused } from "../live/live.ts";
import type { Mac } from "./mac.ts";
import { macValue } from "./requests.ts";

const reported = compile(tuple([arr(obj({ name: str(), path: str() }))]));

const answer = compile(
  tuple([str(), obj({ ok: bool(), error: str(), value: macValue })])
);

export function macCalls(mac: Mac): Calls {
  return [
    [
      "macFolders",
      (args) =>
        reported.check(args)
          ? mac.report(args[0])
          : refused("That is not a list of folders."),
    ],
    [
      "macAnswer",
      (args) => {
        if (!answer.check(args)) {
          return refused("That is not an answer Imp reads.");
        }

        const [id, reply] = args;

        return mac.answered(id, reply)
          ? ok
          : refused("No request waits for that answer.");
      },
    ],
  ];
}
