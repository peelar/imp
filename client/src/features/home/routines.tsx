// The bar above the thread of something the imp repeats on a schedule (a routine, in the host's words): when it runs,
// what it does, how its last run went, and the person's controls to run it now, pause it or stop it.
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { Confirm } from "../../kit/layout.tsx";
import { KeyBadge } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { Routine } from "../../app/types.ts";
import { runOn, useCall } from "../../app/use-call.ts";

function routineStatus(r: Routine) {
  if (r.running) {
    return "Running now";
  }

  if (r.asked) {
    return "Starting soon";
  }

  if (r.paused) {
    return "Paused";
  }

  return r.next === "" ? "Not scheduled" : `Next ${r.next}`;
}

function routineLast(r: Routine) {
  if (r.last === "") {
    return "Not run yet";
  }

  return r.failed ? `Last run failed ${r.last}` : `Last ran ${r.last}`;
}

export function RoutineBar({ routine }: { readonly routine: Routine }) {
  const { keys, newChat } = useShell();
  const [run, state] = useCall();
  const [asking, setAsking] = useState(false);
  const busy = state.pending;

  return (
    <div className="s-row s-routine-bar" data-testid="routine-bar">
      <div className="s-column s-stack s-gap-sm s-routine-inner">
        <div className="s-inline s-gap-sm s-wrap s-baseline">
          <span className="t-label ink-strong">Repeats</span>
          <span className="t-subheading" data-testid="routine-when">
            {routine.when}
          </span>
          <span className="s-grow" />
          <span className="t-label" data-testid="routine-status">
            {routineStatus(routine)}
          </span>
        </div>
        <p className="t-body ink-muted" data-testid="routine-instruction">
          {routine.instruction}
        </p>
        <div className="s-inline s-gap-sm s-wrap">
          <span
            className={`t-small s-grow s-routine-last ${routine.failed ? "ink-danger" : "ink-muted"}`}
            data-testid="routine-last"
          >
            {routineLast(routine)}
          </span>
          <span className="s-inline s-gap-sm">
            <Button
              disabled={busy || routine.running || routine.asked}
              keys="Meta+R"
              onPress={() => {
                runOn("routinesRun", run("routinesRun", routine.id));
              }}
              testId="routine-run"
              variant="ink"
            >
              <Icon name="play" size={12} />
              Run now
              {keys && <KeyBadge at="end" chord="Meta+R" />}
            </Button>
            <Button
              disabled={busy}
              onPress={() => {
                runOn(
                  "routinesPause",
                  run("routinesPause", routine.id, !routine.paused)
                );
              }}
              testId="routine-pause"
              variant="secondary"
            >
              {routine.paused ? "Resume" : "Pause"}
            </Button>
            <Button
              disabled={busy}
              onPress={() => {
                setAsking(true);
              }}
              testId="routine-delete"
              variant="quiet-danger"
            >
              Stop
            </Button>
          </span>
        </div>
      </div>
      <Confirm
        label="Delete"
        message="Your imp stops repeating it, and this thread goes with it."
        onCancel={() => {
          setAsking(false);
        }}
        onConfirm={() => {
          const remove = async () => {
            await run("routinesDelete", routine.id);
            newChat();
          };

          runOn("routinesDelete", remove());
        }}
        open={asking}
        question="Stop doing this?"
        testId="routine-delete"
      />
    </div>
  );
}
