// Onboarding's choice of computer: a cloud computer, a computer of the person's on the tailnet, or a container on this
// machine, and only what the chosen one needs. Its parts shared with Settings are in computer.tsx.
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Waiting } from "../../kit/layout.tsx";
import { CloudKey, SetupPrompt } from "./computer-settings.tsx";
import { useEvery } from "../../app/env.ts";
import { openURL, WizardFold, WizardTitle } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { Computer } from "../../app/types.ts";
import { runOn, useCall } from "../../app/use-call.ts";

/** A computer of the person's that the onboarding found ready, and the one press that makes it the imp's. */
function FoundComputer({
  name,
  onPress,
  disabled,
}: {
  readonly name: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
}) {
  return (
    <button
      className="s-found"
      data-testid={`computer-device-${name}`}
      disabled={disabled}
      onClick={onPress}
      type="button"
    >
      <span className="k-mark k-mark-8 k-mark-success" />
      <span className="t-subheading s-grow wrap-anywhere">{name}</span>
      <span className="t-label s-found-use">Use →</span>
    </button>
  );
}

/** What the onboarding shows of the person's own computers: the tailnet's trouble, the setup prompt, or those found. */
function OwnComputer({
  computer,
  pending,
  use,
}: {
  readonly computer: Computer;
  readonly pending: boolean;
  readonly use: (id: string) => void;
}) {
  const usable = computer.devices.filter((d) => d.problem === "");

  return (
    <>
      {computer.tailnetError !== "" && (
        <p className="t-body ink-danger" data-testid="computer-tailnet-error">
          {computer.tailnetError}
        </p>
      )}
      {computer.tailnetError === "" && usable.length === 0 && (
        <>
          <p className="t-body ink-muted">
            Give this prompt to a coding agent on a Linux computer.
          </p>
          <SetupPrompt prompt={computer.setupPrompt} />
          <Waiting testId="computer-watching">Waiting…</Waiting>
        </>
      )}
      {computer.tailnetError === "" && usable.length > 0 && (
        <>
          <span className="t-label ink-strong" data-testid="computer-found">
            {usable.length === 1 ? "Found it" : `Found ${usable.length}`}
          </span>
          {usable.map((d) => (
            <FoundComputer
              disabled={pending}
              key={d.id}
              name={d.name}
              onPress={() => {
                use(d.id);
              }}
            />
          ))}
        </>
      )}
    </>
  );
}

/** The cloud computer's choice: where its key comes from, and the field that takes it. */
function CloudChoice({
  busy,
  save,
}: {
  readonly busy: boolean;
  readonly save: (key: string) => void;
}) {
  return (
    <>
      <p className="t-body ink-muted">
        Paste a key from{" "}
        <a
          className="ink-strong"
          data-testid="computer-cloud-key-link"
          href="https://e2b.dev/dashboard"
          onClick={(event) => {
            event.preventDefault();
            openURL("https://e2b.dev/dashboard");
          }}
        >
          e2b.dev/dashboard
        </a>
        .
      </p>
      <CloudKey busy={busy} label="Use" save={save} />
    </>
  );
}

/**
 * Onboarding's second step: which computer, then only what that one needs. A section waiting on something done
 * outside Imp (a computer set up with the setup prompt, a container engine started) has the host look again every few
 * seconds, so it shows up without a click.
 */
export function ComputerWizard({
  onChosen,
}: {
  readonly onChosen: () => void;
}) {
  const { account } = useShell();
  const { computer } = account;
  const [choice, setChoice] = useState("");
  const [run, state] = useCall();
  const [look] = useCall();
  const usable = computer.devices.filter((d) => d.problem === "");
  const needs = computer.status === "none";

  // What the chosen section waits on, done outside Imp: a computer set up with the prompt, or a container engine.
  const outside =
    choice === "own"
      ? usable.length === 0
      : choice === "container" && !computer.containerAvailable;

  const awaited = needs && !state.pending && outside;

  useEvery(awaited, 5000, () => {
    runOn("computerRefresh", look("computerRefresh"));
  });

  const choose = async (name: string, ...args: string[]) => {
    const reply = await run(name, ...args);

    if (reply?.ok) {
      onChosen();
    }
  };

  const toggle = (next: string) => {
    setChoice(choice === next ? "" : next);
  };

  return (
    <div className="s-stack s-gap-ms rises" data-testid="onboarding-computer">
      <WizardTitle note="Where your imp works." title="Give it a computer" />
      <WizardFold
        label="Cloud computer"
        onPress={() => {
          toggle("cloud");
        }}
        open={choice === "cloud"}
        primary={choice === ""}
        testId="choose-cloud"
      >
        <CloudChoice
          busy={state.pending}
          save={(key) => {
            runOn("computerSetCloudKey", choose("computerSetCloudKey", key));
          }}
        />
      </WizardFold>
      <WizardFold
        label="Your computer"
        onPress={() => {
          toggle("own");
        }}
        open={choice === "own"}
        testId="choose-own"
      >
        <OwnComputer
          computer={computer}
          pending={state.pending}
          use={(id) => {
            runOn("computerUseOwn", choose("computerUseOwn", id));
          }}
        />
      </WizardFold>
      <div className="s-start">
        <Button
          disabled={state.pending}
          onPress={() => {
            if (computer.containerAvailable) {
              runOn("computerUseContainer", choose("computerUseContainer"));
            } else {
              toggle("container");
            }
          }}
          testId="computer-skip"
          variant="quiet"
        >
          Skip, use a container here
        </Button>
      </div>
      {choice === "container" && !computer.containerAvailable && (
        <>
          <p
            className="t-body ink-muted"
            data-testid="computer-container-problem"
          >
            {computer.containerProblem}
          </p>
          <Waiting testId="computer-watching">Waiting…</Waiting>
        </>
      )}
      {state.pending && <Waiting>Setting it up…</Waiting>}
      {!state.pending && state.error !== "" && (
        <p className="t-body ink-danger" data-testid="computer-switch-error">
          {state.error}
        </p>
      )}
    </div>
  );
}
