// The design system's controls (docs/design.md): buttons in each of their looks, fields, checks, switches, choices and
// tabs. Their colours, type and spacing are the tokens' (tokens.css), set in kit.css by class: a screen passes what a
// control says and does, never how it looks.
import { type ReactNode, useEffect, useId, useRef } from "react";
import { Icon } from "./icon.tsx";
import { useOpenLink } from "./data.tsx";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "accent"
  | "quiet"
  | "danger"
  | "quiet-danger"
  | "ink";

export function Button({
  children,
  onPress,
  variant = "secondary",
  disabled = false,
  label,
  keys,
  testId,
}: {
  readonly children?: ReactNode;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  readonly label?: string;
  /** The shortcut it answers to, such as "Meta+S", which a screen reader hears. */
  readonly keys?: string;
  readonly testId?: string;
}) {
  return (
    <button
      aria-keyshortcuts={keys}
      aria-label={label}
      className={`k-button k-button-${variant}`}
      data-testid={testId}
      disabled={disabled}
      onClick={onPress}
      type="button"
    >
      {children}
    </button>
  );
}

/** A link in a button's look, for what opens in the browser (GitHub's sign-in page, a repository). */
export function ButtonLink({
  children,
  href,
  variant = "secondary",
  testId,
}: {
  readonly children?: ReactNode;
  readonly href: string;
  readonly variant?: ButtonVariant;
  readonly testId?: string;
}) {
  const open = useOpenLink();

  return (
    <a
      className={`k-button k-button-${variant}`}
      data-testid={testId}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        open(href);
      }}
      rel="noreferrer"
      target="_blank"
    >
      {children}
    </a>
  );
}

/** A link in the accent that opens in the person's browser. */
export function Link({
  href,
  children,
  testId,
}: {
  readonly href: string;
  readonly children?: ReactNode;
  readonly testId?: string;
}) {
  const open = useOpenLink();

  return (
    <a
      className="k-link"
      data-testid={testId}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        open(href);
      }}
      rel="noreferrer"
      target="_blank"
    >
      {children}
    </a>
  );
}

/** A square button with an icon; `boxed` puts it in a hairline, as the bars' controls are. */
export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  boxed = false,
  pressed,
  keys,
  children,
  testId,
}: {
  readonly icon: string;
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly boxed?: boolean;
  readonly pressed?: boolean;
  readonly keys?: string;
  /** Beside the icon, such as a shortcut's badge. */
  readonly children?: ReactNode;
  readonly testId?: string;
}) {
  return (
    <button
      aria-keyshortcuts={keys}
      aria-label={label}
      aria-pressed={pressed}
      className={`k-icon-button${boxed ? " k-boxed" : ""}`}
      data-testid={testId}
      disabled={disabled}
      onClick={onPress}
      type="button"
    >
      <Icon name={icon} size={boxed ? 15 : 14} />
      {children}
    </button>
  );
}

type FieldType =
  | "text"
  | "password"
  | "search"
  | "email"
  | "number"
  | "url"
  | "date";

export function TextField({
  value,
  onChange,
  onSubmit,
  onCancel,
  label,
  placeholder,
  type = "text",
  mono = false,
  autoFocus = false,
  icon,
  bare = false,
  id,
  testId,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly onCancel?: () => void;
  readonly label: string;
  readonly placeholder?: string;
  readonly type?: FieldType;
  readonly mono?: boolean;
  readonly autoFocus?: boolean;
  readonly icon?: string;
  /** No box of its own: it sits in a FieldRow. */
  readonly bare?: boolean;
  readonly id?: string;
  readonly testId?: string;
}) {
  const field = useRef<HTMLInputElement>(null);

  // Only a field the person just asked for, such as Rename's, takes the keyboard as it shows.
  useEffect(() => {
    if (autoFocus) {
      field.current?.focus();
    }
  }, [autoFocus]);

  const input = (
    <input
      aria-label={label}
      autoCapitalize={mono ? "none" : undefined}
      autoCorrect={mono ? "off" : undefined}
      className={`k-field${mono ? " t-mono" : " t-lead"}${bare || icon ? " k-bare" : ""}`}
      data-testid={testId}
      id={id}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          !event.nativeEvent.isComposing &&
          onSubmit
        ) {
          event.preventDefault();
          onSubmit();
        } else if (event.key === "Escape" && onCancel) {
          event.preventDefault();
          onCancel();
        }
      }}
      placeholder={placeholder}
      ref={field}
      spellCheck={mono ? false : undefined}
      type={type}
      value={value}
    />
  );

  return icon ? (
    <div className="k-search">
      <Icon name={icon} size={14} tone="faint" />
      {input}
    </div>
  ) : (
    input
  );
}

export function TextArea({
  value,
  onChange,
  onSubmit,
  label,
  placeholder,
  rows = 4,
  testId,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly label: string;
  readonly placeholder?: string;
  readonly rows?: number;
  readonly testId?: string;
}) {
  return (
    <textarea
      aria-label={label}
      className="k-field k-area t-lead"
      data-testid={testId}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.metaKey && onSubmit) {
          event.preventDefault();
          onSubmit();
        }
      }}
      placeholder={placeholder}
      rows={rows}
      value={value}
    />
  );
}

/** A field with its action inside one hairline box: the field takes the room, the button sits at its end. */
export function FieldRow({ children }: { readonly children?: ReactNode }) {
  return <div className="k-field-row">{children}</div>;
}

export function Checkbox({
  checked,
  onChange,
  label,
  testId,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly testId?: string;
}) {
  return (
    <label className="k-check">
      <input
        aria-label={label}
        checked={checked}
        className="k-check-input"
        data-testid={testId}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        type="checkbox"
      />
      {checked && <Icon name="check" size={12} />}
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  testId,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly testId?: string;
}) {
  return (
    <button
      aria-checked={checked}
      aria-label={label}
      className="k-switch"
      data-testid={testId}
      onClick={() => {
        onChange(!checked);
      }}
      role="switch"
      type="button"
    >
      <span className="k-switch-knob" />
    </button>
  );
}

type Option = string | { readonly value: string; readonly label: string };

/** Whether an option is only its value, which is also its label. */
const isBare = (option: Option): option is string => typeof option === "string";

const optionOf = (option: Option) =>
  isBare(option) ? { value: option, label: option } : option;

export function Select({
  value,
  options,
  onChange,
  label,
  testId,
}: {
  readonly value: string;
  readonly options: readonly Option[];
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly testId?: string;
}) {
  return (
    <select
      aria-label={label}
      className="k-select t-small"
      data-testid={testId}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      value={value}
    >
      {options.map((given) => {
        const option = optionOf(given);

        return (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        );
      })}
    </select>
  );
}

/** A few choices side by side, the chosen one filled in ink. Each option's testId is `<testId>-<value>`. */
export function Segmented({
  value,
  options,
  onChange,
  label,
  disabled = false,
  testId,
}: {
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly disabled?: boolean;
  readonly testId?: string;
}) {
  const group = useId();

  return (
    <div aria-label={label} className="k-segmented" role="radiogroup">
      {options.map((option) => (
        <label className="k-segment t-control" key={option.value}>
          <input
            checked={option.value === value}
            className="k-choice-input"
            data-testid={testId ? `${testId}-${option.value}` : undefined}
            disabled={disabled}
            name={group}
            // A press on the chosen option chooses it again, as a press on any other does.
            onClick={() => {
              onChange(option.value);
            }}
            readOnly
            type="radio"
            value={option.value}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

/** Tabs along a rule: the open one in ink over an ink bar. Each tab's testId is `<testId>-<id>`. */
export function Tabs({
  value,
  tabs,
  onChange,
  label,
  testId,
}: {
  readonly value: string;
  readonly tabs: readonly {
    readonly id: string;
    readonly label: string;
    readonly count?: number;
  }[];
  readonly onChange: (id: string) => void;
  readonly label: string;
  readonly testId?: string;
}) {
  return (
    <fieldset aria-label={label} className="k-tabs">
      {tabs.map((tab) => (
        <button
          aria-pressed={tab.id === value}
          className="k-tab"
          data-testid={testId ? `${testId}-${tab.id}` : undefined}
          key={tab.id}
          onClick={() => {
            onChange(tab.id);
          }}
          type="button"
        >
          <span className="t-label">{tab.label}</span>
          {tab.count !== undefined && tab.count > 0 && (
            <span className="k-tab-count t-mono">{tab.count}</span>
          )}
        </button>
      ))}
    </fieldset>
  );
}
