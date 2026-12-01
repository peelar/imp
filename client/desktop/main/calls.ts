// What the shell's page may ask the Mac app for, by name, over the one IPC channel main.ts answers. Each call checks
// its arguments against a pi-schema schema first: they come from a page, which is outside the main process.
import {
  arr,
  bool,
  compile,
  num,
  obj,
  str,
  tuple,
  type Validator,
} from "@earendil-works/pi-schema";
import { app, type BrowserWindow } from "electron";
import { chatgptSignIn } from "./chatgpt.ts";
import {
  cloudPoll,
  cloudSignIn,
  cloudSignOut,
  forgetSession,
} from "./cloud.ts";
import type { Helper } from "./helper.ts";
import type { Command } from "./menu.ts";
import { openLink, said } from "./links.ts";
import { chooseFolder, folders, macDo, removeFolder } from "./mac-folders.ts";
import { saveHost, savedHost } from "./places.ts";
import { askRestart, readyVersion } from "./update.ts";

/** What the calls reach: the host's address, the helper, and the window, when there is one. */
export type CallsContext = {
  readonly host: () => string;
  readonly rememberHost: (address: string) => void;
  readonly helper: Helper;
  readonly window: () => BrowserWindow | undefined;
  /** Puts the commands on the shell's screen in the menu bar. */
  readonly showCommands: (commands: readonly Command[]) => void;
};

const NO_MEETING = {
  available: false,
  phase: "idle",
  app: "",
  title: "",
  error: "",
  note: "",
  transcript: "",
  id: "",
  startedAt: 0,
  endedAt: 0,
};

const NONE = compile(tuple([]));
const TEXT = compile(tuple([str()]));

/** A call that takes the arguments `args` describes, and refuses any others. */
function define<A, R>(args: Validator<A>, run: (given: A) => R | Promise<R>) {
  return async (given: readonly unknown[]) => {
    const checked = args.validate(given);

    if (!checked.ok) {
      throw new Error("Imp does not answer that.");
    }

    return await run(checked.value);
  };
}

/** The commands on the shell's screen: each a chord with ⌘ or ⌃ in it, and the control's name. */
const commands = compile(
  tuple([
    arr(
      obj({
        chord: str({
          pattern:
            "^(Control\\+)?(Alt\\+)?(Shift\\+)?Meta\\+[^+]{1,6}$|^Control\\+[^+]{1,6}$",
        }),
        label: str({ minLength: 1, maxLength: 80 }),
      }),
      { maxItems: 40 }
    ),
  ])
);

const request = compile(
  tuple([
    obj({ op: str(), path: str(), to: str(), text: str() }, { open: true }),
  ])
);

export function shellCalls({
  host,
  rememberHost,
  helper,
  window,
  showCommands,
}: CallsContext) {
  const meeting = async (
    op: string,
    args: Readonly<Record<string, string | boolean>> = {}
  ) =>
    helper.available ? await helper.ask(`meeting.${op}`, args) : NO_MEETING;

  return {
    host: define(NONE, () => host()),
    setHost: define(TEXT, async ([next]) => {
      await saveHost(next);
      rememberHost(await savedHost());
      await forgetSession();
    }),
    cloudSignIn: define(NONE, async () => await cloudSignIn(host())),
    cloudPoll: define(NONE, async () => await cloudPoll(host())),
    cloudSignOut: define(NONE, async () => {
      await cloudSignOut(host());
    }),
    chatgptSignIn: define(
      TEXT,
      async ([url]) => await chatgptSignIn(window(), url)
    ),
    openLink: define(TEXT, async ([url]) => {
      await openLink(url);
    }),
    update: define(NONE, async () => await readyVersion()),
    restart: define(NONE, async () => {
      await askRestart();
      app.quit();
    }),
    meeting: define(NONE, async () => await meeting("state")),
    meetingDo: define(
      compile(tuple([str({ pattern: "^[a-z]+$" }), str()])),
      async ([op, value]) =>
        await meeting(op, { on: value === "on", title: value })
    ),
    startDictation: define(NONE, async () =>
      helper.available
        ? await helper.ask("dictation.start")
        : { ok: false, error: "service-not-allowed" }
    ),
    stopDictation: define(compile(tuple([bool()])), async ([abort]) => {
      if (helper.available) {
        await helper.ask(abort ? "dictation.abort" : "dictation.stop");
      }
    }),
    macFolders: define(NONE, async () => await folders()),
    chooseMacFolder: define(NONE, async () => await chooseFolder(window())),
    removeMacFolder: define(TEXT, async ([at]) => await removeFolder(at)),
    macDo: define(request, async ([asked]) => {
      try {
        return { ok: true, error: "", value: await macDo(asked) };
      } catch (cause) {
        return { ok: false, error: said(cause), value: null };
      }
    }),
    badge: define(compile(tuple([num()])), ([count]) => {
      app.setBadgeCount(count > 0 ? Math.floor(count) : 0);
    }),
    quit: define(NONE, () => {
      app.quit();
    }),
    setCommands: define(commands, ([list]) => {
      showCommands(list);
    }),
  };
}
