// What the kit reads and writes through: an app's operations, and opening a link. The shell and the frame each hand the
// kit their own (shell/live.ts reaches the host; frame/runtime.tsx reaches the shell over the bridge), so an app's
// screen is the same code wherever it runs.
import { createContext, useContext, useEffect, useRef, useState } from "react";

export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };

/** What a write answers: whether it was done, and why not. */
export type Reply = { readonly ok: boolean; readonly error: string };

/** Who follows a read: `answer` hears each answer, `failed` why it stopped. */
export type ReadListener = {
  readonly answer: (value: Json) => void;
  readonly failed: (why: string) => void;
};

export type AppData = {
  /** Follows a read for `listener`. Answers how to stop following it. */
  readonly read: (
    name: string,
    args: readonly Json[],
    listener: ReadListener
  ) => () => void;
  readonly write: (name: string, args: readonly Json[]) => Promise<Reply>;
};

/** What a read that never started answers to stop it, and what reports a read's failure where no screen listens. */
const stopNothing = () => {
  // There is nothing to stop or to tell.
};

const NO_DATA: AppData = {
  read: (_name, _args, { failed }) => {
    failed("This screen has no app to read.");

    return stopNothing;
  },
  write: async () =>
    await Promise.resolve({ ok: false, error: "This screen has no app." }),
};

export const DataContext = createContext<AppData>(NO_DATA);

/** Opens a web address in the person's browser: a new tab on the web, the default browser in the Mac app. */
export const OpenLinkContext = createContext<(url: string) => void>((url) => {
  window.open(url, "_blank", "noopener,noreferrer");
});

export const useOpenLink = () => useContext(OpenLinkContext);

/** Why the screen's reads failed; "" while they work. */
const ErrorContext = createContext<{
  readonly error: string;
  readonly report: (why: string) => void;
}>({ error: "", report: stopNothing });

export { ErrorContext as ReadErrorContext };

export function useReadError() {
  return useContext(ErrorContext).error;
}

/** A read, live: undefined until the first answer, then each answer the host sends after a write. */
export function useRead<T = Json>(
  name: string,
  ...args: Json[]
): T | undefined {
  const data = useContext(DataContext);
  const { report } = useContext(ErrorContext);

  const [value, setValue] = useState<{
    readonly of: string;
    readonly answer: Json;
  }>();

  const key = JSON.stringify([name, args]);
  // The read the effect follows: a new one only when its name or arguments change, not with every render's array.
  const asked = useRef({ name, args });

  // Runs before the effect below, so it follows the read this render asked for.
  useEffect(() => {
    asked.current = { name, args };
  });

  useEffect(() => {
    const { name: following, args: given } = asked.current;

    return data.read(following, given, {
      answer: (answer) => {
        report("");
        setValue({ of: key, answer });
      },
      failed: report,
    });
  }, [data, key, report]);

  // SAFETY: the screen names the shape its read answers; the kit cannot check an app's own types.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an app's answer is JSON the kit cannot check against the screen's own type.
  return value?.of === key ? (value.answer as T) : undefined;
}

/** A write: call it with the operation's params in order. It never throws. */
export function useWrite(name: string) {
  const data = useContext(DataContext);

  return async (...args: Json[]): Promise<Reply> => {
    try {
      return await data.write(name, args);
    } catch (cause) {
      return {
        ok: false,
        error: cause instanceof Error ? cause.message : String(cause),
      };
    }
  };
}

/** Opens a web address in the person's browser. */
export function openLink(url: string) {
  window.dispatchEvent(new CustomEvent("imp:open", { detail: url }));
}
