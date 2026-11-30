// How long a person's computer has run today, against their daily allowance (docs/cloud.md, "The imp's computer"). A
// run starts when the computer starts or resumes, and ends when it pauses: when the Imp pauses it, or when E2B does at
// the end of its timeout, which the Imp set and so knows. The days are UTC days. The ledger is plain data the Imp keeps in
// its storage, so a run is counted the same whether or not the object stayed awake through it.
import { compile, int, obj, opt, str } from "@earendil-works/pi-schema";

export const ledger = compile(
  obj(
    {
      /** The UTC day `usedMs` counts, as YYYY-MM-DD. */
      day: str(),
      /** Running time of that day's finished runs, and of the current run up to `since`. */
      usedMs: int({ minimum: 0 }),
      /** When the current run's uncounted time starts; absent while the computer is not running. */
      since: opt(int()),
      /** When E2B pauses the current run at the latest, by the timeout the Imp last gave it. */
      until: opt(int()),
    },
    { open: true }
  )
);

export type Ledger = {
  readonly day: string;
  readonly usedMs: number;
  readonly since?: number;
  readonly until?: number;
};

const DAY_MS = 24 * 60 * 60_000;

/** The UTC day of `at`, as YYYY-MM-DD. */
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** When the UTC day of `at` began. */
const startOf = (at: number) => Math.floor(at / DAY_MS) * DAY_MS;

/**
 * The ledger with the current run counted up to `now`: its time until `now`, or until E2B paused it if that came first.
 * A new day starts from nothing, and a run that crossed midnight counts only its part in the new day.
 */
export function settle(ledger: Ledger | undefined, now: number): Ledger {
  const today = dayOf(now);

  if (ledger?.since === undefined) {
    return {
      day: today,
      usedMs: ledger?.day === today ? ledger.usedMs : 0,
    };
  }

  const end = Math.min(now, ledger.until ?? now);

  const from =
    ledger.day === today ? ledger.since : Math.max(ledger.since, startOf(now));

  const before = ledger.day === today ? ledger.usedMs : 0;
  const usedMs = before + Math.max(0, end - from);

  // A run is over once E2B pauses it, at `until`. A Worker's clock stands still within a request, so an alarm set for
  // `until` reads exactly `until`.
  return ledger.until === undefined || now >= ledger.until
    ? { day: today, usedMs }
    : { day: today, usedMs, since: now, until: ledger.until };
}

/** The running time left today, in ms, after the settled ledger: none once the allowance is used. */
export const leftMs = (settled: Ledger, allowanceMs: number) =>
  Math.max(0, allowanceMs - settled.usedMs);

/** A run that starts or goes on at `now`, which E2B pauses by `until` at the latest. */
export const running = (
  settled: Ledger,
  now: number,
  until: number
): Ledger => ({
  day: settled.day,
  usedMs: settled.usedMs,
  since: now,
  until,
});

/** The ledger once the Imp paused the computer at `now`. */
export const paused = (ledger: Ledger | undefined, now: number): Ledger => {
  const settled = settle(ledger, now);

  return { day: settled.day, usedMs: settled.usedMs };
};
