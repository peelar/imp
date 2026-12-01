// The kit's larger parts, which an app's screen is put together from: a screen's header, a field with its label,
// numbers that matter as stats, cards in a grid, a table, a timeline, badges, a sheet a form opens in, and a menu of
// quieter choices. Each holds a pattern Imp's screens share, so a screen built from them reads like the rest of Imp
// without a look of its own; their looks are in blocks.css.
import { type ReactNode, useId, useRef } from "react";
import { IconButton } from "./controls.tsx";
import { Icon } from "./icon.tsx";
import { Dialog } from "./layout.tsx";
import { Headline } from "./text.tsx";

/**
 * The top of a screen: its title in the display serif with the script capital, a line under it, and the screen's main
 * actions at its end, such as a primary "Log a run" and a Menu.
 */
export function Header({
  title,
  subtitle,
  actions,
  testId,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly actions?: ReactNode;
  readonly testId?: string;
}) {
  return (
    <header className="k-header" data-testid={testId}>
      <div className="k-header-words">
        <Headline size="page">{title}</Headline>
        {subtitle && <p className="t-body ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="k-header-actions">{actions}</div>}
    </header>
  );
}

/** A control with its name over it in small capitals, and a hint or what is wrong under it. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  readonly children?: ReactNode;
}) {
  return (
    <label className="k-field-box">
      <span className="t-label">{label}</span>
      {children}
      {(error ?? hint) && (
        <span className={`t-small ${error ? "ink-danger" : "ink-muted"}`}>
          {error ?? hint}
        </span>
      )}
    </label>
  );
}

/** A number that matters, large in the display serif, with its unit, its name under it and a line of detail. */
export function Stat({
  label,
  value,
  unit,
  detail,
  tone = "strong",
  testId,
}: {
  readonly label: string;
  readonly value: string | number;
  readonly unit?: string;
  /** Such as "+3.2 km on last week". */
  readonly detail?: string;
  /** The detail's colour: `success` for better, `danger` for worse. */
  readonly tone?: "strong" | "muted" | "accent" | "success" | "danger";
  readonly testId?: string;
}) {
  return (
    <div className="k-stat" data-testid={testId}>
      <span className="k-stat-value">
        {value}
        {unit && <span className="k-stat-unit">{unit}</span>}
      </span>
      <span className="t-label">{label}</span>
      {detail && <span className={`t-small ink-${tone}`}>{detail}</span>}
    </div>
  );
}

/** Stats side by side over an ink rule, a hairline between them; they wrap on a narrow window. */
export function Stats({ children }: { readonly children?: ReactNode }) {
  return <div className="k-stats">{children}</div>;
}

/** Cards, or any parts, in columns as wide as `min` allows: three or four on a wide window, one on a phone. */
export function Grid({
  children,
  min = "md",
}: {
  readonly children?: ReactNode;
  readonly min?: "sm" | "md" | "lg";
}) {
  return <div className={`k-grid k-grid-${min}`}>{children}</div>;
}

/** A box ruled in a hairline, with an optional name and aside over its content; `onPress` makes it a button. */
export function Card({
  title,
  aside,
  children,
  onPress,
  testId,
}: {
  readonly title?: string;
  readonly aside?: ReactNode;
  readonly children?: ReactNode;
  readonly onPress?: () => void;
  readonly testId?: string;
}) {
  const content = (
    <>
      {(title !== undefined || aside !== undefined) && (
        <span className="k-card-head">
          {title !== undefined && (
            <span className="t-subheading k-grow">{title}</span>
          )}
          {aside !== undefined && <span className="t-label">{aside}</span>}
        </span>
      )}
      {children}
    </>
  );

  return onPress ? (
    <button
      className="k-card k-card-pressable"
      data-testid={testId}
      onClick={onPress}
      type="button"
    >
      {content}
    </button>
  ) : (
    <div className="k-card" data-testid={testId}>
      {content}
    </div>
  );
}

/** A short state in small capitals, such as "Done", "Overdue" or "PB", tinted by its tone. */
export function Badge({
  children,
  tone = "neutral",
}: {
  readonly children?: ReactNode;
  readonly tone?: "neutral" | "accent" | "success" | "warning" | "danger";
}) {
  return <span className={`k-badge k-badge-${tone}`}>{children}</span>;
}

/** A table's column: its key in each row, its heading, and whether its cells read as numbers at its end. */
export type TableColumn = {
  readonly key: string;
  readonly label: string;
  readonly align?: "start" | "end";
  readonly mono?: boolean;
};

/** A table's row: its id, and a cell for each column's key. */
export type TableRow = { readonly id: string } & Readonly<
  Record<string, ReactNode>
>;

/** Rows under a ruled head, for what the person compares across columns; `onRowPress` opens a row. */
export function Table({
  columns,
  rows,
  label,
  onRowPress,
  testId,
}: {
  readonly columns: readonly TableColumn[];
  readonly rows: readonly TableRow[];
  readonly label: string;
  readonly onRowPress?: (id: string) => void;
  readonly testId?: string;
}) {
  return (
    <div className="k-table-box">
      <table aria-label={label} className="k-table" data-testid={testId}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                className={`t-label${column.align === "end" ? " k-end" : ""}`}
                key={column.key}
                scope="col"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              className={onRowPress ? "k-pressable" : undefined}
              key={row.id}
              onClick={
                onRowPress
                  ? () => {
                      onRowPress(row.id);
                    }
                  : undefined
              }
            >
              {columns.map((column) => (
                <td
                  className={`${column.mono ? "t-mono" : "t-body"}${column.align === "end" ? " k-end" : ""}`}
                  key={column.key}
                >
                  {row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One moment in a timeline. */
export type TimelineItem = {
  readonly id: string;
  /** When, in words, such as `when(run.date)`. */
  readonly when: string;
  readonly title: ReactNode;
  readonly detail?: ReactNode;
  readonly tone?: "ink" | "accent" | "success" | "danger";
};

/** Moments down a hairline, newest first as the screen orders them, each with a mark, when it was and what. */
export function Timeline({
  items,
  testId,
}: {
  readonly items: readonly TimelineItem[];
  readonly testId?: string;
}) {
  return (
    <ol className="k-timeline" data-testid={testId}>
      {items.map((item) => (
        <li className="k-timeline-item" key={item.id}>
          <span
            aria-hidden="true"
            className={`k-timeline-mark k-mark-${item.tone ?? "ink"}`}
          />
          <span className="t-label">{item.when}</span>
          <span className="t-lead">{item.title}</span>
          {item.detail !== undefined && (
            <span className="t-small ink-muted">{item.detail}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * A panel that opens at the window's edge (its foot on a phone) for a form or a detail, so the screen behind keeps its
 * place: its title, a close button, its content, and its actions at its foot. Escape and a click outside close it.
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
  actions,
  testId,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly children?: ReactNode;
  /** Its buttons, such as Cancel and a primary Save. */
  readonly actions?: ReactNode;
  readonly testId?: string;
}) {
  return (
    <Dialog label={title} onClose={onClose} open={open} sheet testId={testId}>
      <div className="k-sheet-head">
        <h2 className="t-title k-grow">{title}</h2>
        <IconButton
          icon="close"
          label="Close"
          onPress={onClose}
          testId={testId ? `${testId}-close` : undefined}
        />
      </div>
      <div className="k-sheet-body">{children}</div>
      {actions && <div className="k-sheet-foot">{actions}</div>}
    </Dialog>
  );
}

/** One choice in a Menu. */
export type MenuItem = {
  readonly label: string;
  readonly onPress: () => void;
  /** Ticked, as the unit in use. */
  readonly checked?: boolean;
  readonly tone?: "danger";
};

/**
 * Quieter choices behind one button, such as units, export or delete everything: a list that opens under the button and
 * closes on a choice, Escape or a click elsewhere.
 */
export function Menu({
  items,
  label,
  icon = "ellipsis",
  testId,
}: {
  readonly items: readonly MenuItem[];
  readonly label: string;
  readonly icon?: string;
  readonly testId?: string;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);

  /** Puts the list under the button, held inside the window, as it opens. */
  const place = () => {
    const box = anchor.current?.getBoundingClientRect();
    const element = list.current;

    if (box && element) {
      const width = element.offsetWidth;

      element.style.top = `${String(box.bottom + 4)}px`;
      element.style.left = `${String(Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8)))}px`;
    }
  };

  return (
    <>
      <span
        className="k-menu-anchor"
        onClickCapture={() => {
          requestAnimationFrame(place);
        }}
        ref={anchor}
      >
        <button
          aria-label={label}
          className="k-icon-button k-boxed"
          data-testid={testId}
          popoverTarget={`${id}-menu`}
          type="button"
        >
          <Icon name={icon} />
        </button>
      </span>
      <div className="k-menu" id={`${id}-menu`} popover="auto" ref={list}>
        {items.map((item) => (
          <button
            className={`k-menu-item${item.tone === "danger" ? " ink-danger" : ""}`}
            data-testid={
              testId
                ? `${testId}-${item.label.toLowerCase().replaceAll(/\W+/g, "-")}`
                : undefined
            }
            key={item.label}
            onClick={() => {
              list.current?.hidePopover();
              item.onPress();
            }}
            type="button"
          >
            <span className="t-body k-grow">{item.label}</span>
            {item.checked && <Icon name="check" />}
          </button>
        ))}
      </div>
    </>
  );
}
