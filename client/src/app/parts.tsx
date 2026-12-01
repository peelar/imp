// Small parts more than one screen of the shell uses: a shortcut's keys, a device code sign-in's code, a wizard's
// title, and the layout every Settings tab shares.
import type { ReactNode } from "react";
import { Button } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { ErrorNote, Waiting } from "../kit/layout.tsx";
import { native } from "./native.ts";

/** A chord as the Mac writes it: "Control+Meta+S" is ⌃⌘S. */
export const keysOf = (chord: string) =>
  chord
    .replaceAll("Control+", "⌃")
    .replaceAll("Alt+", "⌥")
    .replaceAll("Shift+", "⇧")
    .replaceAll("Meta+", "⌘");

/**
 * A shortcut's keys on its control (which is position: relative), shown while ⌘ is held: over its top corner at the
 * "end" or the "start", for a "tab" inside it beside its symbol, or "inline" at a row's end.
 */
export function KeyBadge({
  chord,
  at,
}: {
  readonly chord: string;
  readonly at: "end" | "start" | "tab" | "inline";
}) {
  return (
    <span
      aria-hidden="true"
      className={`t-key s-key-${at}`}
      data-testid={`keys-${chord}`}
    >
      {keysOf(chord)}
    </span>
  );
}

/** Copies text to the clipboard. */
export const copyText = (text: string) => {
  navigator.clipboard.writeText(text).catch((cause: unknown) => {
    console.warn("copy:", cause);
  });
};

/** Opens a web address in the person's browser: the default browser in the Mac app, a new tab on the web. */
export const openURL = (url: string) => {
  if (native) {
    native.openLink(url);
  } else {
    globalThis.open(url, "_blank", "noopener,noreferrer");
  }
};

/**
 * A device code sign-in's code, while it waits for the person: the code with Copy, the link to the page they enter it
 * on, and that it is waiting. ChatGPT's, GitHub's and Imp's cloud's show it. Each testId starts with `prefix`.
 */
export function DeviceCode({
  code,
  url,
  site,
  prefix,
}: {
  readonly code: string;
  readonly url: string;
  readonly site: string;
  readonly prefix: string;
}) {
  return (
    <div className="s-stack s-gap-ms" data-testid={`${prefix}waiting`}>
      <div className="k-field-row">
        <span
          className="t-code s-grow s-select-all"
          data-testid={`${prefix}code`}
        >
          {code}
        </span>
        <Button
          onPress={() => {
            copyText(code);
          }}
          testId={`${prefix}copy`}
          variant="secondary"
        >
          <Icon name="copy" size={13} />
          Copy
        </Button>
      </div>
      <OpenButton label={`Open ${site}`} testId={`${prefix}open`} url={url} />
      <Waiting>Waiting for approval…</Waiting>
    </div>
  );
}

/** A full-width link in the accent that opens a page in the person's browser. */
export function OpenButton({
  label,
  url,
  onPress,
  disabled = false,
  testId,
}: {
  readonly label: string;
  readonly url: string;
  readonly onPress?: () => void;
  readonly disabled?: boolean;
  readonly testId?: string;
}) {
  return (
    <a
      aria-disabled={disabled}
      className="s-open t-mono"
      data-testid={testId}
      href={url}
      onClick={(event) => {
        event.preventDefault();

        if (!disabled) {
          (
            onPress ??
            (() => {
              openURL(url);
            })
          )();
        }
      }}
      rel="noreferrer"
      target="_blank"
    >
      {label}
      <Icon name="open" size={14} />
    </a>
  );
}

/** A wizard screen's question, and one short line under it. */
export function WizardTitle({
  title,
  note,
}: {
  readonly title: string;
  readonly note: string;
}) {
  return (
    <div className="s-stack s-gap-xs">
      <h2 className="t-title">{title}</h2>
      <p className="t-body ink-muted">{note}</p>
    </div>
  );
}

/** A wizard's full-width button: the step's answer when `primary`, another way when not. */
export function WizardButton({
  label,
  onPress,
  primary = false,
  disabled = false,
  open,
  testId,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly primary?: boolean;
  readonly disabled?: boolean;
  /** A fold's button: whether what it holds shows beneath it. */
  readonly open?: boolean;
  readonly testId?: string;
}) {
  return (
    <button
      aria-expanded={open}
      className={`s-wizard-button t-control-lg${primary ? " s-primary" : ""}`}
      data-testid={testId}
      disabled={disabled}
      onClick={onPress}
      type="button"
    >
      <span>{label}</span>
      <span aria-hidden="true">{open === true ? "↓" : "→"}</span>
    </button>
  );
}

/** A wizard's button that opens what it holds beneath it, in place. */
export function WizardFold({
  label,
  onPress,
  primary = false,
  open,
  disabled = false,
  children,
  testId,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly primary?: boolean;
  readonly open: boolean;
  readonly disabled?: boolean;
  readonly children?: ReactNode;
  readonly testId?: string;
}) {
  return (
    <div className="s-stack">
      <WizardButton
        disabled={disabled}
        label={label}
        onPress={onPress}
        open={open}
        primary={primary}
        testId={testId}
      />
      {open && <div className="s-fold">{children}</div>}
    </div>
  );
}

/** Settings' layout, which every tab shares: a line that says what the tab is for, then its sections. */
export function SettingsPage({
  intro,
  testId,
  children,
}: {
  readonly intro: string;
  readonly testId?: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="s-stack s-gap-xl" data-testid={testId}>
      <p className="t-body ink-muted">{intro}</p>
      {children}
    </div>
  );
}

/** One thing in a section: its name, what it is under it, and its actions at its end. */
export function SettingsRow({
  children,
  testId,
}: {
  readonly children?: ReactNode;
  readonly testId?: string;
}) {
  return (
    <div className="s-settings-row" data-testid={testId}>
      {children}
    </div>
  );
}

/** A section with no rows yet, or still loading them. */
export function SettingsEmpty({
  message,
  testId,
}: {
  readonly message: string;
  readonly testId?: string;
}) {
  return (
    <p className="s-settings-empty t-body ink-muted" data-testid={testId}>
      {message}
    </p>
  );
}

/** What adds to a section or changes it, below its rows. */
export function SettingsFoot({
  children,
  testId,
}: {
  readonly children?: ReactNode;
  readonly testId?: string;
}) {
  return (
    <div className="s-stack s-gap-sm s-settings-foot" data-testid={testId}>
      {children}
    </div>
  );
}

/** Why a section's last action failed, under its rows; nothing when it didn't. */
export function SettingsError({
  message,
  testId,
}: {
  readonly message: string;
  readonly testId?: string;
}) {
  return message ? (
    <div className="s-settings-foot">
      <ErrorNote message={message} testId={testId} />
    </div>
  ) : null;
}

/** "No. 03": a count as the catalogue numbers it. */
export const numbered = (n: number) => `No. ${String(n).padStart(2, "0")}`;
