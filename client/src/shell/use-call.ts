// A call to the host from a screen, by name when it runs: whether one is under way, what the last one answered, and
// why it failed. One hook stands for a group of calls that share a state, such as the computer's switches.
import { useCallback, useRef, useState } from "react";
import type { Json } from "../kit/data.tsx";
import { call, HostError } from "./live.ts";
import type { Reply } from "./types.ts";

export type CallState<T> = {
  readonly pending: boolean;
  /** The last answer; undefined before the first, and after a call that failed. */
  readonly answer: T | undefined;
  /** Why the last call failed to reach the host; undefined when it reached it. */
  readonly failure: HostError | undefined;
  /** The error a refused call answered, or why it failed to reach the host; "" for none. */
  readonly error: string;
};

const IDLE = { pending: false, answer: undefined, failure: undefined, error: "" };

const errorOf = (answer: unknown) =>
  typeof answer === "object" && answer !== null && "error" in answer && typeof answer.error === "string"
    ? answer.error
    : "";

/**
 * Calls by name. `run(name, ...args)` sends one and answers its reply, or undefined when it failed or when another
 * is under way (unless `queue`, which sends every one).
 */
export function useCall<T = Reply>({ queue = false } = {}) {
  const [state, setState] = useState<CallState<T>>(IDLE);
  const running = useRef(0);

  const run = useCallback(
    async (name: string, ...args: Json[]): Promise<T | undefined> => {
      if (running.current > 0 && !queue) {
        return undefined;
      }

      running.current += 1;
      setState((now) => ({ ...now, pending: true }));
      try {
        const answer = await call<T>(name, args);

        setState({ pending: running.current > 1, answer, failure: undefined, error: errorOf(answer) });

        return answer;
      } catch (cause) {
        const failure = cause instanceof HostError ? cause : new HostError(String(cause));

        setState({ pending: running.current > 1, answer: undefined, failure, error: failure.message });

        return undefined;
      } finally {
        running.current -= 1;
      }
    },
    [queue]
  );

  const reset = useCallback(() => {
    setState(IDLE);
  }, []);

  return [run, state, reset] as const;
}

/** Whether a reply says the call was done. */
export const done = (reply: unknown) =>
  typeof reply === "object" && reply !== null && "ok" in reply && reply.ok === true;

/** Sends a call whose answer no screen shows, such as archiving a chat. */
export function send(name: string, ...args: Json[]) {
  call(name, args).catch((cause: unknown) => {
    console.warn(`${name}:`, cause);
  });
}
