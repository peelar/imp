// The folders on the person's Mac they shared with the imp, as the Mac app last reported them. They are kept in memory
// only: the Mac app reports them again whenever what the account stream shows differs from its own list, so a host
// that restarted hears them back as soon as the app reconnects. The Mac checks every path again itself; the host
// checks first so the imp hears a clear reason, and so a request outside them never reaches the Mac.
import path from "node:path";

/** A folder on the person's Mac they shared with the imp: the name Finder shows, and its full path. */
export type MacFolder = { readonly name: string; readonly path: string };

/** A full path as the Mac writes it, with nothing to resolve: no `.` or `..`, no repeated or trailing slash. */
const plain = (at: string) =>
  at.startsWith("/") &&
  at.length > 1 &&
  path.posix.normalize(at) === at &&
  !at.endsWith("/");

/** The first folder of a report that Imp cannot use; undefined when it can use them all. */
export const unusable = (folders: readonly MacFolder[]) =>
  folders.find((folder) => !plain(folder.path) || !folder.name.trim());

/** The shared folder `at` is in, or the folder itself; undefined when it is in none. */
export const folderOf = (folders: readonly MacFolder[], at: string) =>
  plain(at)
    ? folders.find(
        (folder) => at === folder.path || at.startsWith(`${folder.path}/`)
      )
    : undefined;
