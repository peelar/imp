// What the shell's page may ask the Mac app for, by name, over the one IPC channel main.ts answers. Each call checks
// its arguments against a pi-schema schema first: they come from a page, which is outside the main process.
import {
  arr,
  bool,
  compile,
  lit,
  num,
  obj,
  str,
  tuple,
  union,
  type Validator,
} from "@earendil-works/pi-schema";
import { app, systemPreferences, type BrowserWindow } from "electron";
import { captureScreenRegion } from "./capture.ts";
import { chatgptSignIn } from "./chatgpt.ts";
import {
  cloudPoll,
  cloudSignIn,
  cloudSignOut,
  forgetSession,
} from "./cloud.ts";
import type { Helper } from "./helper.ts";
import { openLink, said } from "./links.ts";
import {
  addFolders,
  chooseFolder,
  folders,
  macDo,
  removeFolder,
  revealFolder,
} from "./mac-folders.ts";
import type { Command } from "./menu.ts";
import type { NoticeInput } from "./notifications.ts";
import { saveHost, savedHost } from "./places.ts";
import type { TrayAppItem } from "./tray.ts";
import { askRestart, readyVersion } from "./update.ts";

/** What the calls reach in main.ts: the host's address, helper, windows, theme, tray, and notifications. */
export type CallsContext = {
  readonly agent: boolean;
  readonly host: () => string;
  readonly rememberHost: (address: string) => void;
  readonly helper: Helper;
  readonly window: () => BrowserWindow | undefined;
  readonly showCommands: (commands: readonly Command[]) => void;
  readonly setScheme: (scheme: "system" | "light" | "dark") => void;
  readonly setBadge: (count: number) => void;
  readonly setTitle: (title: string) => void;
  readonly setProgress: (value: number) => void;
  readonly setApps: (apps: readonly TrayAppItem[]) => void;
  readonly notify: (notice: NoticeInput) => void;
  readonly openQuickAsk: () => void;
  readonly hideQuickAsk: () => void;
  readonly quickAskSend: (text: string) => void;
  readonly quickAskGo: (route: string) => void;
  readonly openWindow: (route: string) => void;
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

/** Where there is no helper: no models to offer, and Apple's recognizer chosen. */
const NO_SPEECH = { language: "", choice: "apple", models: [] };

const NONE = compile(tuple([]));
const TEXT = compile(tuple([str()]));
const TEXT_LIST = compile(tuple([arr(str(), { maxItems: 50 })]));
const FLAG = compile(tuple([bool()]));
const NUMBER = compile(tuple([num()]));

const SCHEME = compile(
  tuple([union([lit("system"), lit("light"), lit("dark")])])
);

const ROUTE = compile(tuple([str({ pattern: "^/[A-Za-z0-9/_-]{0,120}$" })]));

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

const appsSchema = compile(
  tuple([
    arr(
      obj({
        id: str({ minLength: 1, maxLength: 80 }),
        name: str({ minLength: 1, maxLength: 80 }),
      }),
      { maxItems: 40 }
    ),
  ])
);

const noticeSchema = compile(
  tuple([
    obj({
      id: str({ minLength: 1, maxLength: 120 }),
      title: str({ minLength: 1, maxLength: 160 }),
      body: str({ maxLength: 400 }),
      urgent: bool(),
    }),
  ])
);

const request = compile(
  tuple([
    obj({ op: str(), path: str(), to: str(), text: str() }, { open: true }),
  ])
);

async function touchIdCheck(reason: string, agent: boolean) {
  if (
    agent ||
    process.platform !== "darwin" ||
    !systemPreferences.canPromptTouchID()
  ) {
    return { available: false, ok: true };
  }

  try {
    await systemPreferences.promptTouchID(reason);

    return { available: true, ok: true };
  } catch {
    return { available: true, ok: false };
  }
}

function macCalls(ctx: CallsContext) {
  const meeting = async (
    op: string,
    args: Readonly<Record<string, string | boolean>> = {}
  ) =>
    (await ctx.helper.ready())
      ? await ctx.helper.ask(`meeting.${op}`, args)
      : NO_MEETING;

  const speech = async (op: string, model = "") =>
    (await ctx.helper.ready())
      ? await ctx.helper.ask(`speech.${op}`, { model })
      : NO_SPEECH;

  return {
    meeting: define(NONE, async () => await meeting("state")),
    speech: define(NONE, async () => await speech("state")),
    speechDo: define(
      compile(
        tuple([str({ pattern: "^[a-z]+$" }), str({ pattern: "^[a-z0-9-]*$" })])
      ),
      async ([op, model]) => await speech(op, model)
    ),
    meetingDo: define(
      compile(tuple([str({ pattern: "^[a-z]+$" }), str()])),
      async ([op, value]) =>
        await meeting(op, { on: value === "on", title: value })
    ),
    startDictation: define(NONE, async () =>
      (await ctx.helper.ready())
        ? await ctx.helper.ask("dictation.start")
        : { ok: false, error: "service-not-allowed" }
    ),
    stopDictation: define(FLAG, async ([abort]) => {
      if (await ctx.helper.ready()) {
        await ctx.helper.ask(abort ? "dictation.abort" : "dictation.stop");
      }
    }),
    macFolders: define(NONE, async () => await folders()),
    chooseMacFolder: define(NONE, async () => await chooseFolder(ctx.window())),
    addMacFolders: define(
      TEXT_LIST,
      async ([paths]) => await addFolders(paths)
    ),
    removeMacFolder: define(TEXT, async ([at]) => await removeFolder(at)),
    revealMacFolder: define(TEXT, async ([at]) => {
      await revealFolder(at);
    }),
    macDo: define(request, async ([asked]) => {
      try {
        return { ok: true, error: "", value: await macDo(asked) };
      } catch (cause) {
        return { ok: false, error: said(cause), value: null };
      }
    }),
    openAtLogin: define(NONE, () =>
      process.platform === "darwin"
        ? app.getLoginItemSettings().openAtLogin
        : false
    ),
    setOpenAtLogin: define(FLAG, ([on]) => {
      if (process.platform === "darwin" && app.isPackaged) {
        app.setLoginItemSettings({ openAtLogin: on });
      }

      return process.platform === "darwin"
        ? app.getLoginItemSettings().openAtLogin
        : false;
    }),
    touchId: define(
      TEXT,
      async ([reason]) => await touchIdCheck(reason, ctx.agent)
    ),
    captureScreen: define(
      NONE,
      async () => await captureScreenRegion(ctx.window(), ctx.agent)
    ),
  };
}

function desktopChromeCalls(ctx: CallsContext) {
  return {
    notify: define(noticeSchema, ([notice]) => {
      ctx.notify(notice);
    }),
    badge: define(NUMBER, ([count]) => {
      ctx.setBadge(count);
    }),
    setScheme: define(SCHEME, ([scheme]) => {
      ctx.setScheme(scheme);
    }),
    setTitle: define(TEXT, ([title]) => {
      ctx.setTitle(title);
    }),
    setProgress: define(NUMBER, ([value]) => {
      ctx.setProgress(value);
    }),
    setApps: define(appsSchema, ([apps]) => {
      ctx.setApps(apps);
    }),
    setCommands: define(commands, ([list]) => {
      ctx.showCommands(list);
    }),
    openQuickAsk: define(NONE, () => {
      ctx.openQuickAsk();
    }),
    hideQuickAsk: define(NONE, () => {
      ctx.hideQuickAsk();
    }),
    quickAskSend: define(TEXT, ([text]) => {
      ctx.quickAskSend(text);
    }),
    quickAskGo: define(ROUTE, ([route]) => {
      ctx.quickAskGo(route);
    }),
    openWindow: define(ROUTE, ([route]) => {
      ctx.openWindow(route);
    }),
  };
}

export function shellCalls(ctx: CallsContext) {
  return {
    host: define(NONE, () => ctx.host()),
    setHost: define(TEXT, async ([next]) => {
      await saveHost(next);
      ctx.rememberHost(await savedHost());
      await forgetSession();
    }),
    cloudSignIn: define(NONE, async () => await cloudSignIn(ctx.host())),
    cloudPoll: define(NONE, async () => await cloudPoll(ctx.host())),
    cloudSignOut: define(NONE, async () => {
      await cloudSignOut(ctx.host());
    }),
    chatgptSignIn: define(
      TEXT,
      async ([url]) => await chatgptSignIn(ctx.window(), url)
    ),
    openLink: define(TEXT, async ([url]) => {
      await openLink(url);
    }),
    update: define(NONE, async () => await readyVersion()),
    restart: define(NONE, async () => {
      await askRestart();
      app.quit();
    }),
    ...macCalls(ctx),
    ...desktopChromeCalls(ctx),
  };
}
