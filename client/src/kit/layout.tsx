// The kit's layout and structure: the page's column, stacks and rows, sections with their ink rule, a list's rows, what
// an empty list says, a callout, a progress bar, a mark, and the question asked before what can't be undone. Their
// spacing is the tokens' (tokens.css): a screen names a step of the scale, never a length.
import { type ReactNode, useEffect, useRef } from "react";
import { Icon } from "./icon.tsx";
import type { Tone } from "./text.tsx";

export type Space =
  | "none"
  | "xxs"
  | "xs"
  | "sm"
  | "ms"
  | "md"
  | "lg"
  | "xl"
  | "xxl";

const gapOf = (gap: Space) => (gap === "none" ? "0" : `var(--space-${gap})`);

/** The app's page: one column of reading, as wide as Imp's, centered, with its edge; `wide` for a dashboard. */
export function Page({
  children,
  gap = "lg",
  width = "reading",
}: {
  readonly children?: ReactNode;
  readonly gap?: Space;
  readonly width?: "reading" | "wide";
}) {
  return (
    <div
      className={`k-page${width === "wide" ? " k-page-wide" : ""}`}
      style={{ gap: gapOf(gap) }}
    >
      {children}
    </div>
  );
}

type StackProps = {
  readonly children?: ReactNode;
  readonly direction?: "column" | "row";
  readonly gap?: Space;
  readonly align?: "start" | "center" | "end" | "baseline" | "stretch";
  readonly justify?: "start" | "center" | "end" | "between";
  readonly wrap?: boolean;
  readonly grow?: boolean;
  readonly testId?: string;
};

const ALIGN = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  baseline: "baseline",
  stretch: "stretch",
} as const;

const JUSTIFY = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  between: "space-between",
} as const;

export function Stack({
  children,
  direction = "column",
  gap = "sm",
  align,
  justify,
  wrap = false,
  grow = false,
  testId,
}: StackProps) {
  return (
    <div
      className={`k-stack${grow ? " k-grow" : ""}`}
      data-direction={direction}
      data-testid={testId}
      style={{
        flexDirection: direction,
        gap: gapOf(gap),
        alignItems: align ? ALIGN[align] : undefined,
        justifyContent: justify ? JUSTIFY[justify] : undefined,
        flexWrap: wrap ? "wrap" : undefined,
      }}
    >
      {children}
    </div>
  );
}

/** A Stack in a row, its items centered. */
export function Row(props: StackProps) {
  return <Stack align="center" {...props} direction="row" />;
}

export function Divider({ strong = false }: { readonly strong?: boolean }) {
  return <hr className={`k-divider${strong ? " k-strong" : ""}`} />;
}

/** A section: its name in small capitals over an ink rule, a count or state beside it, a note, then its rows. */
export function Section({
  title,
  aside,
  asideTestId,
  note,
  level = 2,
  children,
  testId,
}: {
  readonly title: string;
  readonly aside?: ReactNode;
  readonly asideTestId?: string;
  readonly note?: string;
  readonly level?: 2 | 3;
  readonly children?: ReactNode;
  readonly testId?: string;
}) {
  const Heading = level === 2 ? "h2" : "h3";

  return (
    <section className="k-section" data-testid={testId}>
      <div className="k-section-head">
        <Heading className="t-label ink-strong">{title}</Heading>
        {aside !== undefined && aside !== "" && (
          <span className="t-label" data-testid={asideTestId}>
            {aside}
          </span>
        )}
      </div>
      {note && <p className="k-section-note t-body ink-muted">{note}</p>}
      {children}
    </section>
  );
}

/** One item in a list, ruled off below, washed when pointed at; `actions` sit at its end. */
export function ListRow({
  children,
  actions,
  onPress,
  unread = false,
  testId,
}: {
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
  readonly onPress?: () => void;
  readonly unread?: boolean;
  readonly testId?: string;
}) {
  return (
    <div
      className={`k-list-row${onPress ? " k-pressable" : ""}`}
      data-testid={testId}
    >
      {unread && <span aria-hidden="true" className="k-unread" />}
      {onPress ? (
        <button className="k-list-row-main" onClick={onPress} type="button">
          {children}
        </button>
      ) : (
        <div className="k-list-row-main">{children}</div>
      )}
      {actions && <div className="k-list-row-actions">{actions}</div>}
    </div>
  );
}

/** Imp's engravings, by name. */
const ART = new Map<string, { readonly src: string; readonly alt: string }>([
  [
    "todos",
    {
      src: "/assets/art/todos.jpg",
      alt: "An engraving of a hand ticking a checklist",
    },
  ],
  [
    "workshop",
    {
      src: "/assets/art/workshop.jpg",
      alt: "An engraving of a workshop: a person at a desk among machines",
    },
  ],
]);

/** The engravings as the frame draws them, which has no origin to load a file from: handed in by its runtime. */
export const artSource = { base: "" };

export function Art({
  name,
  wide = false,
}: {
  readonly name: string;
  readonly wide?: boolean;
}) {
  const art = ART.get(name);

  return art ? (
    <img
      alt={art.alt}
      className={wide ? "k-art-wide" : "k-art"}
      src={`${artSource.base}${art.src}`}
    />
  ) : null;
}

/** What a list says when it is empty, centered under it. */
export function Empty({
  title,
  children,
  art,
  testId,
}: {
  readonly title: string;
  readonly children?: ReactNode;
  readonly art?: string;
  readonly testId?: string;
}) {
  return (
    <div className="k-empty" data-testid={testId}>
      {art && <Art name={art} />}
      <h2 className="t-heading">{title}</h2>
      {children && <p className="t-body t-italic ink-muted">{children}</p>}
    </div>
  );
}

/** Something said beside the content: `accent` introduces or asks, `danger` says what went wrong, `neutral` notes. */
export function Callout({
  tone = "neutral",
  children,
  testId,
}: {
  readonly tone?: "accent" | "danger" | "neutral";
  readonly children?: ReactNode;
  readonly testId?: string;
}) {
  return (
    <div className={`k-callout k-callout-${tone}`} data-testid={testId}>
      {children}
    </div>
  );
}

/** What went wrong, in a danger callout with the alert. */
export function ErrorNote({
  message,
  testId,
}: {
  readonly message: string;
  readonly testId?: string;
}) {
  return (
    <Callout tone="danger">
      <div className="k-error-note">
        <Icon name="alert" tone="danger" />
        <p className="t-body wrap-anywhere" data-testid={testId}>
          {message}
        </p>
      </div>
    </Callout>
  );
}

export function Progress({
  value,
  label,
}: {
  readonly value: number;
  readonly label: string;
}) {
  const shown = Math.min(1, Math.max(0, value));

  return (
    <progress aria-label={label} className="k-progress" max={1} value={shown} />
  );
}

/** Waiting on something, with what it waits for in words. */
export function Waiting({
  children,
  testId,
}: {
  readonly children: string;
  readonly testId?: string;
}) {
  return (
    <output className="k-waiting" data-testid={testId}>
      <span aria-hidden="true" className="k-spinner" />
      <span className="t-body t-italic ink-muted">{children}</span>
    </output>
  );
}

export function Mark({
  tone = "accent",
  label,
  pulse = false,
  size = 6,
  testId,
}: {
  readonly tone?: Tone | "warning" | "ink";
  readonly label?: string;
  readonly pulse?: boolean;
  readonly size?: 6 | 7 | 8;
  readonly testId?: string;
}) {
  return (
    <span
      aria-hidden={label ? undefined : "true"}
      aria-label={label}
      className={`k-mark k-mark-${tone} k-mark-${size}${pulse ? " pulses" : ""}`}
      data-testid={testId}
      role={label ? "img" : undefined}
    />
  );
}

/**
 * A dialog in the catalogue's look, modal while `open`: square, ruled in ink, its question in the display serif.
 * Escape and a click outside it call `onClose`.
 */
export function Dialog({
  open,
  label,
  onClose,
  children,
  wide = false,
  sheet = false,
  testId,
}: {
  readonly open: boolean;
  readonly label: string;
  readonly onClose: () => void;
  readonly children?: ReactNode;
  readonly wide?: boolean;
  /** A panel at the window's edge, as a form opens from a screen (blocks.tsx, Sheet). */
  readonly sheet?: boolean;
  readonly testId?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;

    if (open && element && !element.open) {
      element.showModal();
    } else if (!open && element?.open) {
      element.close();
    }
  }, [open]);

  // A click on the backdrop, outside the dialog's box, closes it as Escape does.
  useEffect(() => {
    const element = dialog.current;

    const outside = (event: MouseEvent) => {
      if (event.target === element) {
        onClose();
      }
    };

    element?.addEventListener("click", outside);

    return () => {
      element?.removeEventListener("click", outside);
    };
  }, [onClose]);

  return (
    <dialog
      aria-label={label}
      className={`k-dialog${wide ? " k-dialog-wide" : ""}${sheet ? " k-sheet" : ""}`}
      data-testid={testId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      ref={dialog}
    >
      {open && children}
    </dialog>
  );
}

/** Asks before what can't be undone. Its buttons' testIds are `<testId>-cancel` and `<testId>-confirm`. */
export function Confirm({
  open,
  question,
  message,
  label,
  onConfirm,
  onCancel,
  testId,
}: {
  readonly open: boolean;
  readonly question: string;
  readonly message: string;
  readonly label: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly testId?: string;
}) {
  return (
    <Dialog label={question} onClose={onCancel} open={open}>
      <div className="k-dialog-body">
        <h2 className="t-title">{question}</h2>
        <p className="t-body ink-muted">{message}</p>
      </div>
      <div className="k-dialog-foot">
        <button
          className="k-button k-button-secondary"
          data-testid={testId ? `${testId}-cancel` : undefined}
          onClick={onCancel}
          type="button"
        >
          Cancel
        </button>
        <button
          className="k-button k-button-danger"
          data-testid={testId ? `${testId}-confirm` : undefined}
          onClick={() => {
            onConfirm();
            onCancel();
          }}
          type="button"
        >
          {label}
        </button>
      </div>
    </Dialog>
  );
}
