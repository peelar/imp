// The computer's Settings: the computer in use, the cloud computer and its sizes, the person's own computers, and a
// container on this machine; and the key and setup prompt the onboarding's choice of computer shares
// (computer-wizard.tsx). Its screen is computer.tsx's.
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { Section } from "../../kit/layout.tsx";
import { computerStatus, statusTone } from "./computer.tsx";
import {
  copyText,
  SettingsEmpty,
  SettingsError,
  SettingsFoot,
  SettingsPage,
  SettingsRow,
} from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { Computer } from "../../app/types.ts";
import { runOn, useCall } from "../../app/use-call.ts";

/** A prompt for the person's coding agent: folded, so they see a prompt to hand over, not the setup inside it. */
export function SetupPrompt({ prompt }: { readonly prompt: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="s-setup-prompt" data-testid="computer-setup-prompt">
      <div className="s-inline">
        <button
          aria-expanded={open}
          className="s-fold-button s-grow"
          data-testid="computer-setup-prompt-toggle"
          onClick={() => {
            setOpen(!open);
          }}
          type="button"
        >
          <span aria-hidden="true" className="t-mono s-fold-sign">
            {open ? "−" : "+"}
          </span>
          <span className="t-label">Setup prompt</span>
        </button>
        <Button
          onPress={() => {
            copyText(prompt);
          }}
          testId="computer-setup-prompt-copy"
          variant="quiet"
        >
          <Icon name="copy" size={12} />
          Copy
        </Button>
      </div>
      {open && (
        <pre
          className="s-setup-prompt-text t-mono"
          data-testid="computer-setup-prompt-text"
        >
          {prompt}
        </pre>
      )}
    </div>
  );
}

/** The E2B key a cloud computer needs, pasted once. */
export function CloudKey({
  label,
  busy,
  save,
}: {
  readonly label: string;
  readonly busy: boolean;
  readonly save: (key: string) => void;
}) {
  const [key, setKey] = useState("");

  return (
    <div className="k-field-row">
      <input
        aria-label="E2B API key"
        className="k-field k-bare t-mono"
        data-testid="computer-cloud-key"
        onChange={(event) => {
          setKey(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && key.trim()) {
            save(key.trim());
          }
        }}
        placeholder="e2b_…"
        type="password"
        value={key}
      />
      <Button
        disabled={key.trim() === "" || busy}
        onPress={() => {
          save(key.trim());
        }}
        testId="computer-cloud-key-save"
        variant="primary"
      >
        {label}
      </Button>
    </div>
  );
}

/** The calls that switch the computer, and why the last one failed. */
function useSwitch() {
  const [run, state] = useCall();

  return {
    busy: state.pending,
    error: state.pending ? "" : state.error,
    run: async (name: string, ...args: string[]) => await run(name, ...args),
  };
}

function InUse({
  computer,
  error,
}: {
  readonly computer: Computer;
  readonly error: string;
}) {
  const { go } = useShell();
  const [retry] = useCall();

  return (
    <Section title="In use">
      <SettingsRow>
        <span aria-hidden="true" className="s-symbol-box">
          <Icon
            name={computer.kind === "cloud" ? "cloud" : "computer"}
            size={20}
          />
        </span>
        <div className="s-stack s-gap-xxs s-grow">
          <span className="t-lead wrap-anywhere" data-testid="computer-name">
            {computer.name === "" ? "No computer yet" : computer.name}
          </span>
          <span className="s-inline s-gap-sm">
            <span
              className={`k-mark k-mark-6 k-mark-${statusTone(computer.status)}`}
            />
            <span className="t-label" data-testid="computer-status">
              {computerStatus(computer.status)}
            </span>
          </span>
        </div>
        {computer.status === "failed" && (
          <Button
            onPress={() => {
              runOn("computerRetry", retry("computerRetry"));
            }}
            testId="computer-retry"
          >
            Retry
          </Button>
        )}
        {computer.status === "ready" && (
          <Button
            onPress={() => {
              go("computer");
            }}
            testId="computer-open-screen"
          >
            Open screen <span aria-hidden="true">→</span>
          </Button>
        )}
      </SettingsRow>
      {computer.kind === "dev" && (
        <SettingsEmpty message="This host fixes the computer for development, so there is nothing to choose." />
      )}
      <SettingsError
        message={computer.status === "failed" ? computer.error : ""}
        testId="computer-error"
      />
      <SettingsError message={error} testId="computer-switch-error" />
    </Section>
  );
}

function OwnComputers({
  computer,
  busy,
  use,
}: {
  readonly computer: Computer;
  readonly busy: boolean;
  readonly use: (id: string) => void;
}) {
  const [refresh, refreshing] = useCall();
  const [settingUp, setSettingUp] = useState(false);
  const usable = computer.devices.filter((d) => d.problem === "").length;

  return (
    <Section note="A Linux machine on your tailnet." title="Your computer">
      {computer.devices.map((d) => {
        const inUse = computer.kind === "own" && computer.device === d.id;
        const useWord = d.problem === "" ? "Use" : "";

        return (
          <button
            aria-pressed={inUse}
            className="s-device"
            data-testid={`computer-device-${d.name}`}
            disabled={d.problem !== "" || busy}
            key={d.id}
            onClick={() => {
              if (!inUse) {
                use(d.id);
              }
            }}
            type="button"
          >
            <Icon
              name="computer"
              tone={d.problem === "" ? "strong" : "faint"}
            />
            <span className="s-stack s-gap-xxs s-grow">
              <span
                className={`t-lead ${d.problem === "" ? "ink-strong" : "ink-muted"}`}
              >
                {d.name}
              </span>
              {d.problem !== "" && (
                <span className="t-small ink-muted">{d.problem}</span>
              )}
            </span>
            <span className={`t-label ${inUse ? "ink-strong" : "ink-accent"}`}>
              {inUse ? "In use" : useWord}
            </span>
          </button>
        );
      })}
      {computer.devices.length === 0 && computer.tailnetError === "" && (
        <SettingsEmpty message="No Linux computers on your tailnet yet." />
      )}
      <SettingsError
        message={computer.tailnetError}
        testId="computer-tailnet-error"
      />
      <SettingsFoot>
        <div className="s-inline s-gap-ms">
          {usable > 0 && (
            <Button
              onPress={() => {
                setSettingUp(!settingUp);
              }}
              testId="computer-add"
              variant="quiet"
            >
              {settingUp ? "Hide setup" : "Add a computer"}
            </Button>
          )}
          <Button
            disabled={refreshing.pending}
            onPress={() => {
              runOn("computerRefresh", refresh("computerRefresh"));
            }}
            testId="computer-refresh"
            variant="quiet"
          >
            <Icon name="refresh" size={13} />
            Look again
          </Button>
        </div>
        {(usable === 0 || settingUp) && (
          <>
            <p className="t-body ink-muted">
              Give this prompt to a coding agent on the computer.
            </p>
            <SetupPrompt prompt={computer.setupPrompt} />
          </>
        )}
      </SettingsFoot>
    </Section>
  );
}

type Switch = ReturnType<typeof useSwitch>;

/** The cloud computer: its key until there is one, and its sizes. */
function CloudComputer({
  computer,
  change,
}: {
  readonly computer: Computer;
  readonly change: Switch;
}) {
  return (
    <Section
      note={
        computer.cloudAvailable
          ? "Sleeps when idle, keeps its files."
          : "Paste an API key from e2b.dev/dashboard."
      }
      title="Cloud computer"
    >
      <SettingsFoot>
        {!computer.cloudAvailable && (
          <CloudKey
            busy={change.busy}
            label="Save"
            save={(key) => {
              runOn(
                "computerSetCloudKey",
                change.run("computerSetCloudKey", key)
              );
            }}
          />
        )}
        <div
          aria-label="Cloud computer size"
          className="k-segmented"
          role="radiogroup"
        >
          {computer.sizes.map((z) => (
            <label className="k-segment t-label" key={z.id}>
              <input
                checked={computer.kind === "cloud" && computer.size === z.id}
                className="k-choice-input"
                data-testid={`computer-size-${z.id}`}
                disabled={!computer.cloudAvailable || change.busy}
                name="computer-size"
                // A press on the size in use asks for it again, as a press on any other does.
                onClick={() => {
                  runOn(
                    "computerUseCloud",
                    change.run("computerUseCloud", z.id)
                  );
                }}
                readOnly
                type="radio"
                value={z.id}
              />
              {z.label}
            </label>
          ))}
        </div>
      </SettingsFoot>
    </Section>
  );
}

/** A container on the machine the host runs on, when Docker, OrbStack or Podman is there. */
function ThisMachine({
  computer,
  change,
}: {
  readonly computer: Computer;
  readonly change: Switch;
}) {
  const [refresh, refreshing] = useCall();

  return (
    <Section
      aside="Free"
      note="A container here, through Docker, OrbStack or Podman. Less isolated; the first start takes minutes."
      testId="computer-container-section"
      title="This machine"
    >
      {computer.kind === "container" && (
        <SettingsEmpty message="In use." testId="computer-container-in-use" />
      )}
      {computer.kind !== "container" && computer.containerAvailable && (
        <SettingsFoot>
          <div>
            <Button
              disabled={change.busy}
              onPress={() => {
                runOn(
                  "computerUseContainer",
                  change.run("computerUseContainer")
                );
              }}
              testId="computer-container"
            >
              Use this machine
            </Button>
          </div>
        </SettingsFoot>
      )}
      {computer.kind !== "container" && !computer.containerAvailable && (
        <>
          <SettingsEmpty
            message={computer.containerProblem}
            testId="computer-container-problem"
          />
          <SettingsFoot>
            <div>
              <Button
                disabled={refreshing.pending}
                onPress={() => {
                  runOn("computerRefresh", refresh("computerRefresh"));
                }}
                testId="computer-container-again"
                variant="quiet"
              >
                Look again
              </Button>
            </div>
          </SettingsFoot>
        </>
      )}
    </Section>
  );
}

/** Where the agent works: the computer in use, the cloud computer's sizes, the person's own computers, and a container. */
export function ComputerSettings() {
  const { account } = useShell();
  const { computer } = account;
  const change = useSwitch();

  return (
    <SettingsPage
      intro="The computer your imp works on: its files, its browser and the programs it runs."
      testId="computer"
    >
      <InUse computer={computer} error={change.error} />
      {computer.kind !== "dev" && (
        <>
          <CloudComputer change={change} computer={computer} />
          <OwnComputers
            busy={change.busy}
            computer={computer}
            use={(id) => {
              runOn("computerUseOwn", change.run("computerUseOwn", id));
            }}
          />
          <ThisMachine change={change} computer={computer} />
        </>
      )}
    </SettingsPage>
  );
}
