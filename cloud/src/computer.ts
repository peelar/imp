// The imp's computer in Imp's cloud: one E2B sandbox per person, on the owner's E2B account (machines.ts). It starts
// when the imp first uses it and pauses after ten minutes unused, keeping its files and memory; only the Imp wakes it,
// so the Imp counts all its running time (meter.ts). The imp's tools reach it through pi-env over a WebSocket
// (socket.ts). It runs at most the day's allowance, and the owner can switch one person's off (docs/cloud.md, "The imp's
// computer").
import {
  Connection,
  type DaemonPipe,
  RemoteExecutionEnv,
} from "@earendil-works/pi-env";
import type { Topics } from "../../host/src/live/live.ts";
import type { Machine } from "../../host/src/machine/machine.ts";
import { cloudMachines } from "./machines.ts";
import { type Ledger, ledger, leftMs, running, settle } from "./meter.ts";
import { daemonPipe } from "./socket.ts";

/** The topic the shell's computer state follows (host/src/computer/shell.ts). */
export const TOPIC = "computer";

/** Where the imp works on its computer, as on a self-hosted host's E2B computer. */
export const WORKSPACE = "/home/user/workspace";

const NAME = "Your imp's computer";
const IDLE_MS = 10 * 60_000;
const KEEP_ALIVE_MS = 60_000;

export type ComputerSettings = {
  /** The owner's E2B API key; "" leaves the cloud without computers. */
  readonly apiKey: string;
  /** Signs each computer's agentd token. */
  readonly secret: string;
  /** How long a person's computer may run each UTC day, in minutes; 0 leaves the cloud without computers. */
  readonly dailyMinutes: number;
  /** Whether the owner switched the computer of the person with this email off. */
  readonly stopped: (email: string) => boolean;
  /** The Worker's assets, where a deploy put the computer's files. */
  readonly assets: Fetcher;
};

/** What the Worker's environment says of the computers, read as `ComputerSettings`. */
export const computerSettings = (env: {
  readonly ASSETS: Fetcher;
  readonly E2B_API_KEY?: string;
  readonly MACHINE_SECRET: string;
  readonly COMPUTER_DAILY_MINUTES?: string;
  readonly COMPUTER_STOPPED_EMAILS?: string;
}): ComputerSettings => {
  const stopped = new Set(
    (env.COMPUTER_STOPPED_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );

  const minutes = Math.trunc(Number(env.COMPUTER_DAILY_MINUTES ?? ""));

  return {
    apiKey: env.E2B_API_KEY ?? "",
    secret: env.MACHINE_SECRET,
    dailyMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : 0,
    stopped: (email) => stopped.has(email.trim().toLowerCase()),
    assets: env.ASSETS,
  };
};

/** "2 hours", "1 hour 30 minutes", "45 minutes". */
export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  const parts = [
    hours === 0 ? "" : `${String(hours)} ${hours === 1 ? "hour" : "hours"}`,
    rest === 0 ? "" : `${String(rest)} ${rest === 1 ? "minute" : "minutes"}`,
  ].filter(Boolean);

  return parts.join(" ") || "0 minutes";
}

/** What the imp's tools answer while the computer rests for the day, and the imp tells the person. */
const restingMessage = (minutes: number) =>
  `Your imp's computer has used today's ${duration(minutes)}. It can work on it again tomorrow (days start at midnight UTC). Until then your imp can still answer here and use your apps.`;

/** What the imp's tools answer while the owner has the computer switched off. */
export const OFF_MESSAGE =
  "Your imp's computer is switched off for now. Your imp can still answer here and use your apps.";

export type ComputerStatus =
  | "none"
  | "starting"
  | "ready"
  | "failed"
  | "resting"
  | "off";

/** Why the computer can't run now. */
type Refusal = { readonly status: "off" | "resting"; readonly message: string };

/**
 * The day's running time, in the object's storage, and what stops the computer from running: the owner's switch, or
 * the allowance used up.
 */
function allowance({
  storage,
  settings,
  email,
  changed,
}: Pick<ComputerOptions, "storage" | "settings" | "email" | "changed">) {
  const allowanceMs = settings.dailyMinutes * 60_000;

  const read = (): Ledger | undefined => {
    const checked = ledger.validate(storage.kv.get("computer"));

    return checked.ok ? checked.value : undefined;
  };

  return {
    read,
    write: (next: Ledger) => {
      storage.kv.put("computer", next);
      changed();
    },
    /** What is left of today's allowance at `now`, with the current run counted. */
    left: (now: number) => leftMs(settle(read(), now), allowanceMs),
    refusal: (now: number): Refusal | undefined => {
      if (settings.stopped(email())) {
        return { status: "off", message: OFF_MESSAGE };
      }

      return leftMs(settle(read(), now), allowanceMs) <= 0
        ? { status: "resting", message: restingMessage(settings.dailyMinutes) }
        : undefined;
    },
  };
}

/** What the shell shows of the computer, in the shape client/src/app/types.ts names. */
const shellState = (status: ComputerStatus, error: string) => ({
  kind: status === "none" ? "none" : "cloud",
  status,
  error: status === "failed" ? error : "",
  name: status === "none" ? "" : NAME,
  size: "",
  device: "",
  containerAvailable: false,
  containerProblem: "",
  cloudAvailable: false,
  sizes: [],
  devices: [],
  tailnetError: "",
  setupPrompt: "",
});

const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

export type ComputerOptions = {
  readonly storage: DurableObjectStorage;
  readonly topics: Topics;
  readonly settings: ComputerSettings;
  /** The person's account, which names their computer. */
  readonly account: string;
  /** The person's email, which the owner's stop list names; "" until the Worker has said it. */
  readonly email: () => string;
  /** The time the Imp must look at the computer next changed (`wake()`). */
  readonly changed: () => void;
};

/**
 * The computer's runs: starting or resuming it when it may run, and keeping it awake while it is used, never past what
 * is left of the day's allowance.
 */
function runs(options: ComputerOptions, day: ReturnType<typeof allowance>) {
  const { topics } = options;
  const machines = cloudMachines({ ...options.settings, email: options.email });

  /** What the shell shows of the runs, and the machine of the current one. */
  type RunState = {
    status: ComputerStatus;
    error: string;
    machine: Promise<Machine> | undefined;
  };

  const available =
    options.settings.apiKey !== "" && options.settings.dailyMinutes > 0;

  const state: RunState = {
    status: available ? "ready" : "none",
    error: "",
    machine: undefined,
  };

  let deadline = 0;
  let lastKeepAlive = 0;

  const set = (next: ComputerStatus, why = "") => {
    if (next !== state.status || why !== state.error) {
      state.status = next;
      state.error = why;
      topics.changed(TOPIC);
    }
  };

  /** When E2B pauses a computer kept alive at `at`: after the idle time, or at the deadline. */
  const untilFrom = (at: number) => Math.min(at + IDLE_MS, deadline);

  async function start(): Promise<Machine> {
    const now = Date.now();
    const refused = day.refusal(now);

    if (refused) {
      set(refused.status);

      throw new Error(refused.message);
    }

    set("starting");

    // The run counts from when it was asked for: E2B bills its start too.
    const settled = settle(day.read(), now);

    deadline = now + day.left(now);

    const started = await machines.ensure(
      `cloud:${options.account}`,
      IDLE_MS,
      () => deadline
    );

    lastKeepAlive = Date.now();
    day.write(running(settled, now, untilFrom(lastKeepAlive)));
    set("ready");

    return started;
  }

  return {
    state,
    /** The computer, started or resumed, when it may run. */
    async ensure(): Promise<Machine> {
      const until = day.read()?.until;

      if (
        state.machine === undefined ||
        until === undefined ||
        until <= Date.now()
      ) {
        const next = start();

        state.machine = next;
        next.catch((cause: unknown) => {
          if (state.machine === next) {
            state.machine = undefined;
          }

          if (state.status === "starting") {
            set("failed", message(cause));
          }
        });
      }

      return await state.machine;
    },
    /** Postpones the idle pause while the imp uses the computer, at most once a minute and never past the deadline. */
    touch: () => {
      const now = Date.now();
      const kept = state.machine;
      const until = day.read()?.until ?? 0;

      if (!kept || now - lastKeepAlive < KEEP_ALIVE_MS || until <= now) {
        return;
      }

      lastKeepAlive = now;

      (async () => {
        await (await kept).keepAlive();

        const after = day.read();

        if (after?.since !== undefined) {
          day.write({ ...after, until: untilFrom(now) });
        }
      })().catch((cause: unknown) => {
        console.error(`computer: keepAlive: ${message(cause)}`);
      });
    },
  };
}

/** One person's computer. */
export function openComputer(options: ComputerOptions) {
  const { settings, topics } = options;
  const available = settings.apiKey !== "" && settings.dailyMinutes > 0;
  const day = allowance(options);
  const run = runs(options, day);

  /** The link pi-env runs over now, which ends with the run. */
  let link: DaemonPipe | undefined;

  const connection = new Connection({
    open: async (args) => {
      const pipe = await daemonPipe(
        await (await run.ensure()).daemonSocket(),
        args
      );

      link = pipe;

      // A lost link may mean a paused computer: the next one asks E2B again.
      pipe.onClose(() => {
        run.state.machine = undefined;
      });

      return pipe;
    },
    // pi-env's and the link's own diagnostics, in the Worker's logs.
    onLog: (text) => {
      console.error(`computer: ${text}`);
    },
  });

  return {
    available,
    /** The environment the imp's tools run in, built for each of its tool calls. */
    env: (cwd?: string) => {
      run.touch();

      return new RemoteExecutionEnv({
        connection,
        id: "pi-env:cloud",
        cwd: cwd ?? WORKSPACE,
      });
    },
    /** The computer, started or resumed, for something that is about to use it. */
    machine: async () => {
      const started = await run.ensure();

      run.touch();

      return started;
    },
    touch: run.touch,
    /** When the Imp must look at the computer next: when E2B pauses the current run. */
    wake: (): number | undefined => day.read()?.until,
    /** Counts the time of a run E2B has paused by now, which the next use resumes. */
    check: () => {
      const settled = settle(day.read(), Date.now());

      day.write(settled);

      if (settled.since === undefined) {
        const ending = run.state.machine;

        run.state.machine = undefined;
        topics.changed(TOPIC);

        // E2B pauses a computer at its timeout, but some seconds late: the run ends now, for its tools too. Their next
        // command starts a new link, which asks whether the computer may run.
        link?.close();
        link = undefined;
        (async () => {
          await (await ending)?.suspend();
        })().catch((cause: unknown) => {
          console.error(`computer: pause: ${message(cause)}`);
        });
      }
    },
    /** What the shell shows of the computer. A refusal lifts by itself: a new day, or the owner's switch turned back. */
    state: () => {
      const refused = available ? day.refusal(Date.now()) : undefined;
      const { status, error } = run.state;

      return shellState(
        refused?.status ??
          (status === "resting" || status === "off" ? "ready" : status),
        error
      );
    },
  };
}

export type CloudComputer = ReturnType<typeof openComputer>;
