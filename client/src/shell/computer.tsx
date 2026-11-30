// The computer: its screen (the Computer tab, and a glimpse above the composer while the imp uses the browser), its
// Settings, and the onboarding's choice of computer (a cloud computer, a computer of yours on the tailnet, or a
// container on this machine).
import { useState } from "react";
import { Button } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { Section, Waiting } from "../kit/layout.tsx";
import { useEvery, useShownScheme } from "./env.ts";
import { hostOrigin } from "./live.ts";
import {
  copyText,
  openURL,
  SettingsEmpty,
  SettingsError,
  SettingsFoot,
  SettingsPage,
  SettingsRow,
  WizardFold,
  WizardTitle,
} from "./parts.tsx";
import { useShell } from "./shell.ts";
import type { Computer } from "./types.ts";
import { useCall } from "./use-call.ts";

const STATUS: Record<string, string> = {
  ready: "Ready",
  starting: "Starting…",
  failed: "Not reachable",
  resting: "Resting until tomorrow",
  off: "Switched off",
};

const computerStatus = (status: string) => STATUS[status] ?? "Not chosen yet";

const statusTone = (status: string) => (status === "ready" ? "success" : status === "failed" ? "danger" : "faint");

function waitingTitle(c: Computer) {
  if (c.status === "none") {
    return "Your imp has no computer yet.";
  }

  if (c.status === "failed") {
    return `Could not reach ${c.name}.`;
  }

  if (c.status === "resting") {
    return `${c.name} is resting.`;
  }

  return c.status === "off" ? `${c.name} is switched off.` : `Starting ${c.name}…`;
}

function waitingLine(c: Computer) {
  if (c.status === "none") {
    return "Choose one in Settings.";
  }

  if (c.status === "failed") {
    return c.error;
  }

  if (c.status === "resting") {
    return "It has used today's time, and works again tomorrow. Your imp can still answer and use your apps.";
  }

  return c.status === "off" ? "Your imp can still answer and use your apps." : "A computer that slept wakes up in a few seconds.";
}

/** The address of the computer's screen, which the host serves as a page of its own. */
export const screenAddress = (scheme: string, view = false) =>
  `${hostOrigin()}/computer/screen?embed${view ? "&view" : ""}&scheme=${scheme}`;

/**
 * The Computer tab: its live screen while the computer is ready, and connected only while the tab is open (a watched
 * screen keeps the computer awake); otherwise what it is doing, or a way to choose one. Where the shell cannot show
 * the screen in a frame (the Mac app on Imp's cloud, which has no browser session there), it opens in the browser.
 */
export function ComputerScreen({ shown, framed }: { readonly shown: boolean; readonly framed: boolean }) {
  const { account, inCloud, go } = useShell();
  const scheme = useShownScheme();
  const { computer } = account;

  return (
    <div className="s-computer" data-testid="computer-page">
      <div className="s-computer-head">
        <span className={`k-mark k-mark-6 k-mark-${statusTone(computer.status)}`} />
        <span className="t-body one-line s-grow" data-testid="computer-page-name">
          {computer.name === "" ? "No computer yet" : computer.name}
        </span>
        <span className="t-label" data-testid="computer-page-status">
          {computerStatus(computer.status)}
        </span>
        {computer.status === "ready" && (
          <Button
            onPress={() => {
              openURL(`${hostOrigin()}/computer/screen?scheme=${scheme}`);
            }}
            testId="computer-new-tab"
            variant="secondary"
          >
            New window <span aria-hidden="true">↗</span>
          </Button>
        )}
      </div>
      {computer.status === "ready" && shown && framed && (
        <iframe className="s-frame" data-testid="computer-frame" src={screenAddress(scheme)} title="Your imp's computer" />
      )}
      {computer.status === "ready" && !framed && (
        <div className="s-computer-waiting" data-testid="computer-elsewhere">
          <Icon name="cloud" size={28} />
          <p className="t-title">Its screen opens in a browser window.</p>
        </div>
      )}
      {computer.status !== "ready" && (
        <div className="s-computer-waiting" data-testid="computer-waiting">
          <Icon name={computer.kind === "cloud" ? "cloud" : "computer"} size={28} />
          <p className="t-title" data-testid="computer-waiting-title">
            {waitingTitle(computer)}
          </p>
          <p className="t-body ink-muted wrap-anywhere s-note-measure">{waitingLine(computer)}</p>
          {(computer.status === "none" || computer.status === "failed") && !inCloud && (
            <Button onPress={() => go("settings", "computer")} testId="computer-set-up" variant="secondary">
              Open Settings
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** The computer's screen while the imp uses the browser, above the composer: watched only; a press opens the tab. */
export function ScreenPreview({ compact }: { readonly compact: boolean }) {
  const { go } = useShell();
  const scheme = useShownScheme();

  return (
    <div className={`s-row s-preview-row${compact ? " s-compact" : ""}`} data-testid="screen-preview">
      <div className="s-column s-preview rises">
        <div className="s-preview-head">
          <span className="k-mark k-mark-6 k-mark-accent pulses" />
          <span className="t-label s-grow">Using the browser</span>
          <span className="t-label ink-strong">Watch ↗</span>
        </div>
        <iframe
          className={`s-preview-frame${compact ? " s-compact" : ""}`}
          data-testid="screen-preview-frame"
          src={screenAddress(scheme, true)}
          tabIndex={-1}
          title="Your imp's browser"
        />
        <button
          aria-label="Watch your imp use the browser"
          className="s-cover"
          data-testid="screen-preview-open"
          onClick={() => {
            go("computer");
          }}
          type="button"
        />
      </div>
    </div>
  );
}

/** A prompt for the person's coding agent: folded, so they see a prompt to hand over, not the setup inside it. */
function SetupPrompt({ prompt }: { readonly prompt: string }) {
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
        <pre className="s-setup-prompt-text t-mono" data-testid="computer-setup-prompt-text">
          {prompt}
        </pre>
      )}
    </div>
  );
}

/** The E2B key a cloud computer needs, pasted once. */
function CloudKey({ label, busy, save }: { readonly label: string; readonly busy: boolean; readonly save: (key: string) => void }) {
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
      <Button disabled={key.trim() === "" || busy} onPress={() => save(key.trim())} testId="computer-cloud-key-save" variant="primary">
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
    run: (name: string, ...args: string[]) => run(name, ...args),
  };
}

function InUse({ computer, error }: { readonly computer: Computer; readonly error: string }) {
  const { go } = useShell();
  const [retry] = useCall();

  return (
    <Section title="In use">
      <SettingsRow>
        <span aria-hidden="true" className="s-symbol-box">
          <Icon name={computer.kind === "cloud" ? "cloud" : "computer"} size={20} />
        </span>
        <div className="s-stack s-gap-xxs s-grow">
          <span className="t-lead wrap-anywhere" data-testid="computer-name">
            {computer.name === "" ? "No computer yet" : computer.name}
          </span>
          <span className="s-inline s-gap-sm">
            <span className={`k-mark k-mark-6 k-mark-${statusTone(computer.status)}`} />
            <span className="t-label" data-testid="computer-status">
              {computerStatus(computer.status)}
            </span>
          </span>
        </div>
        {computer.status === "failed" && (
          <Button onPress={() => void retry("computerRetry")} testId="computer-retry">
            Retry
          </Button>
        )}
        {computer.status === "ready" && (
          <Button onPress={() => go("computer")} testId="computer-open-screen">
            Open screen <span aria-hidden="true">→</span>
          </Button>
        )}
      </SettingsRow>
      {computer.kind === "dev" && <SettingsEmpty message="This host fixes the computer for development, so there is nothing to choose." />}
      <SettingsError message={computer.status === "failed" ? computer.error : ""} testId="computer-error" />
      <SettingsError message={error} testId="computer-switch-error" />
    </Section>
  );
}

function OwnComputers({ computer, busy, use }: { readonly computer: Computer; readonly busy: boolean; readonly use: (id: string) => void }) {
  const [refresh, refreshing] = useCall();
  const [settingUp, setSettingUp] = useState(false);
  const usable = computer.devices.filter((d) => d.problem === "").length;

  return (
    <Section note="A Linux machine on your tailnet." title="Your computer">
      {computer.devices.map((d) => {
        const inUse = computer.kind === "own" && computer.device === d.id;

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
            <Icon name="computer" tone={d.problem === "" ? "strong" : "faint"} />
            <span className="s-stack s-gap-xxs s-grow">
              <span className={`t-lead ${d.problem === "" ? "ink-strong" : "ink-muted"}`}>{d.name}</span>
              {d.problem !== "" && <span className="t-small ink-muted">{d.problem}</span>}
            </span>
            <span className={`t-label ${inUse ? "ink-strong" : "ink-accent"}`}>{inUse ? "In use" : d.problem === "" ? "Use" : ""}</span>
          </button>
        );
      })}
      {computer.devices.length === 0 && computer.tailnetError === "" && <SettingsEmpty message="No Linux computers on your tailnet yet." />}
      <SettingsError message={computer.tailnetError} testId="computer-tailnet-error" />
      <SettingsFoot>
        <div className="s-inline s-gap-ms">
          {usable > 0 && (
            <Button onPress={() => setSettingUp(!settingUp)} testId="computer-add" variant="quiet">
              {settingUp ? "Hide setup" : "Add a computer"}
            </Button>
          )}
          <Button disabled={refreshing.pending} onPress={() => void refresh("computerRefresh")} testId="computer-refresh" variant="quiet">
            <Icon name="refresh" size={13} />
            Look again
          </Button>
        </div>
        {(usable === 0 || settingUp) && (
          <>
            <p className="t-body ink-muted">Give this prompt to a coding agent on the computer.</p>
            <SetupPrompt prompt={computer.setupPrompt} />
          </>
        )}
      </SettingsFoot>
    </Section>
  );
}

/** Where the agent works: the computer in use, the cloud computer's sizes, the person's own computers, and a container. */
export function ComputerSettings() {
  const { account } = useShell();
  const { computer } = account;
  const change = useSwitch();
  const [refresh, refreshing] = useCall();

  return (
    <SettingsPage intro="The computer your imp works on: its files, its browser and the programs it runs." testId="computer">
      <InUse computer={computer} error={change.error} />
      {computer.kind !== "dev" && (
        <>
          <Section
            note={computer.cloudAvailable ? "Sleeps when idle, keeps its files." : "Paste an API key from e2b.dev/dashboard."}
            title="Cloud computer"
          >
            <SettingsFoot>
              {!computer.cloudAvailable && (
                <CloudKey busy={change.busy} label="Save" save={(key) => void change.run("computerSetCloudKey", key)} />
              )}
              <div aria-label="Cloud computer size" className="k-segmented" role="radiogroup">
                {computer.sizes.map((z) => (
                  <button
                    aria-checked={computer.kind === "cloud" && computer.size === z.id}
                    className="k-segment t-label"
                    data-testid={`computer-size-${z.id}`}
                    disabled={!computer.cloudAvailable || change.busy}
                    key={z.id}
                    onClick={() => void change.run("computerUseCloud", z.id)}
                    role="radio"
                    type="button"
                  >
                    {z.label}
                  </button>
                ))}
              </div>
            </SettingsFoot>
          </Section>
          <OwnComputers busy={change.busy} computer={computer} use={(id) => void change.run("computerUseOwn", id)} />
          <Section
            aside="Free"
            note="A container here, through Docker, OrbStack or Podman. Less isolated; the first start takes minutes."
            testId="computer-container-section"
            title="This machine"
          >
            {computer.kind === "container" && <SettingsEmpty message="In use." testId="computer-container-in-use" />}
            {computer.kind !== "container" && computer.containerAvailable && (
              <SettingsFoot>
                <div>
                  <Button disabled={change.busy} onPress={() => void change.run("computerUseContainer")} testId="computer-container">
                    Use this machine
                  </Button>
                </div>
              </SettingsFoot>
            )}
            {computer.kind !== "container" && !computer.containerAvailable && (
              <>
                <SettingsEmpty message={computer.containerProblem} testId="computer-container-problem" />
                <SettingsFoot>
                  <div>
                    <Button
                      disabled={refreshing.pending}
                      onPress={() => void refresh("computerRefresh")}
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
        </>
      )}
    </SettingsPage>
  );
}

/** A computer of the person's that the onboarding found ready, and the one press that makes it the imp's. */
function FoundComputer({ name, onPress, disabled }: { readonly name: string; readonly onPress: () => void; readonly disabled: boolean }) {
  return (
    <button className="s-found" data-testid={`computer-device-${name}`} disabled={disabled} onClick={onPress} type="button">
      <span className="k-mark k-mark-8 k-mark-success" />
      <span className="t-subheading wrap-anywhere s-grow">{name}</span>
      <span className="t-label s-found-use">Use →</span>
    </button>
  );
}

/**
 * Onboarding's second step: which computer, then only what that one needs. A section waiting on something done
 * outside Imp (a computer set up with the setup prompt, a container engine started) has the host look again every few
 * seconds, so it shows up without a click.
 */
export function ComputerWizard({ onChosen }: { readonly onChosen: () => void }) {
  const { account } = useShell();
  const { computer } = account;
  const [choice, setChoice] = useState("");
  const [run, state] = useCall();
  const [look] = useCall();
  const usable = computer.devices.filter((d) => d.problem === "");
  const needs = computer.status === "none";
  const awaited =
    needs && !state.pending && ((choice === "own" && usable.length === 0) || (choice === "container" && !computer.containerAvailable));

  useEvery(awaited, 5000, () => void look("computerRefresh"));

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
      <WizardFold label="Cloud computer" onPress={() => toggle("cloud")} open={choice === "cloud"} primary={choice === ""} testId="choose-cloud">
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
        <CloudKey busy={state.pending} label="Use" save={(key) => void choose("computerSetCloudKey", key)} />
      </WizardFold>
      <WizardFold label="Your computer" onPress={() => toggle("own")} open={choice === "own"} testId="choose-own">
        {computer.tailnetError !== "" && (
          <p className="t-body ink-danger" data-testid="computer-tailnet-error">
            {computer.tailnetError}
          </p>
        )}
        {computer.tailnetError === "" && usable.length === 0 && (
          <>
            <p className="t-body ink-muted">Give this prompt to a coding agent on a Linux computer.</p>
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
              <FoundComputer disabled={state.pending} key={d.id} name={d.name} onPress={() => void choose("computerUseOwn", d.id)} />
            ))}
          </>
        )}
      </WizardFold>
      <div className="s-start">
        <Button
          disabled={state.pending}
          onPress={() => {
            if (computer.containerAvailable) {
              void choose("computerUseContainer");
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
          <p className="t-body ink-muted" data-testid="computer-container-problem">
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
