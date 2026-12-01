// The computer's screen: the Computer tab, and a glimpse above the composer while the imp uses the browser. Its Settings
// are computer-settings.tsx's, and the onboarding's choice of computer is computer-wizard.tsx's.

import { Button } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";

import { useShownScheme } from "../../app/env.ts";
import { hostOrigin } from "../../app/live.ts";
import { native } from "../../app/native.ts";
import { openURL } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { Computer } from "../../app/types.ts";

const STATUS = new Map([
  ["ready", "Ready"],
  ["starting", "Starting…"],
  ["failed", "Not reachable"],
  ["resting", "Resting until tomorrow"],
  ["off", "Switched off"],
]);

export const computerStatus = (status: string) =>
  STATUS.get(status) ?? "Not chosen yet";

export function statusTone(status: string) {
  if (status === "ready") {
    return "success";
  }

  return status === "failed" ? "danger" : "faint";
}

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

  return c.status === "off"
    ? `${c.name} is switched off.`
    : `Starting ${c.name}…`;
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

  return c.status === "off"
    ? "Your imp can still answer and use your apps."
    : "A computer that slept wakes up in a few seconds.";
}

/** The address of the computer's screen, which the host serves as a page of its own. */
const screenAddress = (scheme: string, view = false) =>
  `${hostOrigin()}/computer/screen?embed${view ? "&view" : ""}&scheme=${scheme}`;

/**
 * The Computer tab: its live screen while the computer is ready, and connected only while the tab is open (a watched
 * screen keeps the computer awake); otherwise what it is doing, or a way to choose one. Where the shell cannot show
 * the screen in a frame (the Mac app on Imp's cloud, which has no browser session there), it opens in the browser.
 */
export function ComputerScreen({
  shown,
  framed,
}: {
  readonly shown: boolean;
  readonly framed: boolean;
}) {
  const { account, inCloud, go } = useShell();
  const scheme = useShownScheme();
  const { computer } = account;

  return (
    <div className="s-computer" data-testid="computer-page">
      <div className="s-computer-head">
        <span
          className={`k-mark k-mark-6 k-mark-${statusTone(computer.status)}`}
        />
        <span
          className="t-body one-line s-grow"
          data-testid="computer-page-name"
        >
          {computer.name === "" ? "No computer yet" : computer.name}
        </span>
        <span className="t-label" data-testid="computer-page-status">
          {computerStatus(computer.status)}
        </span>
        {computer.status === "ready" && (
          <Button
            onPress={() => {
              if (native) {
                native.openWindow("/computer");
              } else {
                openURL(`${hostOrigin()}/computer/screen?scheme=${scheme}`);
              }
            }}
            testId="computer-new-tab"
            variant="secondary"
          >
            New window <span aria-hidden="true">↗</span>
          </Button>
        )}
      </div>
      {computer.status === "ready" && shown && framed && (
        <iframe
          className="s-frame"
          data-testid="computer-frame"
          src={screenAddress(scheme)}
          title="Your imp's computer"
        />
      )}
      {computer.status === "ready" && !framed && (
        <div className="s-computer-waiting" data-testid="computer-elsewhere">
          <Icon name="cloud" size={28} />
          <p className="t-title">Its screen opens in a browser window.</p>
        </div>
      )}
      {computer.status !== "ready" && (
        <div className="s-computer-waiting" data-testid="computer-waiting">
          <Icon
            name={computer.kind === "cloud" ? "cloud" : "computer"}
            size={28}
          />
          <p className="t-title" data-testid="computer-waiting-title">
            {waitingTitle(computer)}
          </p>
          <p className="t-body ink-muted s-note-measure wrap-anywhere">
            {waitingLine(computer)}
          </p>
          {(computer.status === "none" || computer.status === "failed") &&
            !inCloud && (
              <Button
                onPress={() => {
                  go("settings", "computer");
                }}
                testId="computer-set-up"
                variant="secondary"
              >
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
    <div
      className={`s-row s-preview-row${compact ? " s-compact" : ""}`}
      data-testid="screen-preview"
    >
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
