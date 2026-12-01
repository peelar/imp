// The one way out of the Mac app to another app: a web link, opened in the person's browser. Only http(s) passes, so
// nothing a page hands the app can open a file, another app's URL scheme or a script. And what went wrong, said once.
import { inspect } from "node:util";
import { shell } from "electron";

const WEB = /^https?:\/\//;

/** Opens `url` in the default browser when it is a web address; anything else is left alone. */
export async function openLink(url: string) {
  if (WEB.test(url)) {
    await shell.openExternal(url);
  }
}

/** What went wrong, in a sentence: an error's message, or the value itself. */
export const said = (cause: unknown) =>
  cause instanceof Error ? cause.message : inspect(cause);

/** Writes what went wrong to the app's log (stderr), where a failure nobody waits for still shows. */
export function report(cause: unknown) {
  process.stderr.write(
    `imp: ${cause instanceof Error ? (cause.stack ?? cause.message) : inspect(cause)}\n`
  );
}
