// The app kit: what an app's screen (app.tsx) imports from "@imp/app", beside "react". The screen is a React component,
// its default export, which the shell runs in a sandboxed frame beside its own page and feeds through a bridge to the
// host. The kit is the only way out of the frame: its reads and writes are the app's operations in server.ts, and its
// controls are the shell's own, so an app looks like the rest of Imp without a colour, font or size of its own.
//
// This file declares the kit. client/src/kit/kit.tsx implements it, and its type check fails when the two part.
import type { ReactNode } from "react";
import type { Json } from "./app.ts";

export type { Json } from "./app.ts";

// ---- Data ------------------------------------------------------------------------------------------------------

/** What a write answers: whether it was done, and why not. */
export type Reply = { readonly ok: boolean; readonly error: string };

/**
 * A read of the app's server.ts, live: the answer of the read operation `name` with these arguments (in the order of
 * its `params`), undefined until it first arrives. It answers again after every write, by the person or by the imp.
 * Each distinct read is a stream to the host, of which a screen may keep two open: put what the screen shows in one
 * read's answer, as an object, and filter and sort in the screen.
 */
export declare function useRead<T = Json>(
  name: string,
  ...args: Json[]
): T | undefined;

/** Whether the screen's reads failed, and why: the host could not run them. "" while they work. */
export declare function useReadError(): string;

/** A write of the app's server.ts: call it with the operation's `params` in order. It never throws: read its Reply. */
export declare function useWrite(
  name: string
): (...args: Json[]) => Promise<Reply>;

/** Opens a web address in the person's browser, such as a pull request on GitHub. */
export declare function openLink(url: string): void;

// ---- Layout ----------------------------------------------------------------------------------------------------

/** The spacing scale, on a 4px grid: xxs 2, xs 4, sm 8, ms 12, md 16, lg 24, xl 32, xxl 48. */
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

/**
 * The app's page: one column, centered, with its edge. Wrap the whole screen in it. `reading` (the default) is as wide
 * as Imp's own pages, for lists and forms; `wide` gives a dashboard's stats, charts and grids room on a desktop, and is
 * the same on a phone.
 */
export declare function Page(props: {
  readonly children?: ReactNode;
  readonly gap?: Space;
  readonly width?: "reading" | "wide";
}): ReactNode;

/** Things in a column (the default) or a row, `gap` apart. */
export declare function Stack(props: {
  readonly children?: ReactNode;
  readonly direction?: "column" | "row";
  readonly gap?: Space;
  readonly align?: "start" | "center" | "end" | "baseline" | "stretch";
  readonly justify?: "start" | "center" | "end" | "between";
  readonly wrap?: boolean;
  /** Takes the room the others leave. */
  readonly grow?: boolean;
  readonly testId?: string;
}): ReactNode;

/** A Stack in a row, its items centered. */
export declare function Row(props: Parameters<typeof Stack>[0]): ReactNode;

/** A hairline across the column. */
export declare function Divider(props: {
  readonly strong?: boolean;
}): ReactNode;

// ---- Text ------------------------------------------------------------------------------------------------------

/**
 * The roles of type: `display` (a page's headline, the largest serif), `title`, `heading` and `subheading` (smaller
 * serifs), `lead` (a message, an item's name), `body`, `small`, `label` (small mono capitals: a section's name, a
 * count), `mono` (what a machine reads: an address, a number) and `code`.
 */
export type TextRole =
  | "display"
  | "title"
  | "heading"
  | "subheading"
  | "lead"
  | "body"
  | "small"
  | "label"
  | "mono"
  | "code";

/** The colours text takes, by meaning. */
export type Tone =
  | "strong"
  | "muted"
  | "faint"
  | "accent"
  | "danger"
  | "success";

export declare function Text(props: {
  readonly children?: ReactNode;
  readonly role?: TextRole;
  readonly tone?: Tone;
  readonly italic?: boolean;
  /** Struck through, as a done item. */
  readonly strike?: boolean;
  /** Cut to this many lines with an ellipsis. */
  readonly lines?: number;
  /** A heading's level, for a screen reader: the page's headline is 1. */
  readonly level?: 1 | 2 | 3;
  readonly testId?: string;
}): ReactNode;

/** A headline in the display serif with Imp's script capital, as the shell writes its titles. */
export declare function Headline(props: {
  readonly children: string;
  readonly size?: "page" | "section";
  readonly testId?: string;
}): ReactNode;

/** A link in the accent that opens in the person's browser. */
export declare function Link(props: {
  readonly href: string;
  readonly children?: ReactNode;
  readonly testId?: string;
}): ReactNode;

// ---- Controls --------------------------------------------------------------------------------------------------

/**
 * `primary` is the screen's one main action, filled in the accent; `secondary` any other, outlined; `accent` outlined
 * in the accent; `quiet` small capitals with no box, for what sits beside the content; `danger` a confirmed
 * destructive action; `quiet-danger` a quiet one that turns red when pointed at.
 */
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "accent"
  | "quiet"
  | "danger"
  | "quiet-danger";

export declare function Button(props: {
  readonly children?: ReactNode;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  /** What a screen reader says, when the words or the icon do not. */
  readonly label?: string;
  readonly testId?: string;
}): ReactNode;

/** An icon in the text's colour, 16 pixels unless said. */
export declare function Icon(props: {
  /** One of Imp's icon names: the ones in kit.ts's ICONS. */
  readonly name: string;
  readonly size?: number;
  readonly tone?: Tone;
}): ReactNode;

/** A square button with an icon, such as a row's Done or Delete; `label` says what it does. */
export declare function IconButton(props: {
  /** One of Imp's icon names. */
  readonly icon: string;
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  /** Boxed in a hairline, as the bars' controls are; a row's is not. */
  readonly boxed?: boolean;
  readonly testId?: string;
}): ReactNode;

/** A text field. Enter calls `onSubmit`; Escape calls `onCancel`. */
export declare function TextField(props: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly onCancel?: () => void;
  /** What a screen reader calls the field. */
  readonly label: string;
  readonly placeholder?: string;
  readonly type?:
    | "text"
    | "password"
    | "search"
    | "email"
    | "number"
    | "url"
    | "date";
  readonly mono?: boolean;
  readonly autoFocus?: boolean;
  /** A search's magnifying glass at its start. */
  readonly icon?: string;
  readonly testId?: string;
}): ReactNode;

/** A field of several lines. Enter breaks the line; ⌘Enter calls `onSubmit`. */
export declare function TextArea(props: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly label: string;
  readonly placeholder?: string;
  readonly rows?: number;
  readonly testId?: string;
}): ReactNode;

/**
 * A field with its action inside one hairline box, as Imp's forms have them: the field takes the room, the button sits
 * at its end. Its children are a TextField and a Button.
 */
export declare function FieldRow(props: {
  readonly children?: ReactNode;
}): ReactNode;

/** A square check, filled in ink once checked. */
export declare function Checkbox(props: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly testId?: string;
}): ReactNode;

/** An on and off switch. */
export declare function Switch(props: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly testId?: string;
}): ReactNode;

/** A choice from a list. */
export declare function Select(props: {
  readonly value: string;
  readonly options: readonly (
    | string
    | { readonly value: string; readonly label: string }
  )[];
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly testId?: string;
}): ReactNode;

/** A few choices side by side, the chosen one filled in ink, as Settings' Appearance. */
export declare function Segmented(props: {
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly testId?: string;
}): ReactNode;

/** Tabs along a rule, such as a list's filters: the open one in ink over an ink bar, each with an optional count. */
export declare function Tabs(props: {
  readonly value: string;
  readonly tabs: readonly {
    readonly id: string;
    readonly label: string;
    readonly count?: number;
  }[];
  readonly onChange: (id: string) => void;
  readonly label: string;
  readonly testId?: string;
}): ReactNode;

// ---- Structure -------------------------------------------------------------------------------------------------

/** A section: its name in small capitals over an ink rule, a count or state beside it, then its rows. */
export declare function Section(props: {
  readonly title: string;
  readonly aside?: ReactNode;
  readonly children?: ReactNode;
  readonly testId?: string;
}): ReactNode;

/**
 * One item in a list, ruled off below, washed when pointed at. `onPress` makes the whole row a button; put its other
 * controls in `actions`, which sit at its end. `unread` puts the accent's mark at its edge.
 */
export declare function ListRow(props: {
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
  readonly onPress?: () => void;
  readonly unread?: boolean;
  readonly testId?: string;
}): ReactNode;

/** What a list says when it is empty, centered under it: a headline, a line, and an engraving if the app has one. */
export declare function Empty(props: {
  readonly title: string;
  readonly children?: ReactNode;
  /** One of Imp's engravings: "todos" or "workshop". */
  readonly art?: string;
  readonly testId?: string;
}): ReactNode;

/** Something said beside the content: `accent` introduces or asks, `danger` says what went wrong, `neutral` notes. */
export declare function Callout(props: {
  readonly tone?: "accent" | "danger" | "neutral";
  readonly children?: ReactNode;
  readonly testId?: string;
}): ReactNode;

/** A thin bar that fills from 0 to 1. */
export declare function Progress(props: {
  readonly value: number;
  readonly label: string;
}): ReactNode;

/** A small square mark, such as an item's state. */
export declare function Mark(props: {
  readonly tone?: Tone;
  readonly label?: string;
  readonly pulse?: boolean;
}): ReactNode;

/** Asks before what can't be undone. Shown while `open`; Cancel and Escape call `onCancel`. */
export declare function Confirm(props: {
  readonly open: boolean;
  readonly question: string;
  readonly message: string;
  readonly label: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly testId?: string;
}): ReactNode;

// ---- Building blocks ---------------------------------------------------------------------------------------------

/**
 * The top of a screen: its title in the display serif with Imp's script capital, a line under it, and the screen's
 * main actions at its end, such as a primary Button that opens a Sheet and a Menu. Start every screen with one.
 */
export declare function Header(props: {
  readonly title: string;
  readonly subtitle?: string;
  readonly actions?: ReactNode;
  readonly testId?: string;
}): ReactNode;

/** A control with its name over it in small capitals, and a hint (or, when set, what is wrong) under it. */
export declare function Field(props: {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  readonly children?: ReactNode;
}): ReactNode;

/**
 * A number that matters, large in the display serif: its value, its unit in small capitals beside it, its name under
 * it, and a line of detail such as "+3.2 km on last week" in `tone` (success for better, danger for worse).
 */
export declare function Stat(props: {
  readonly label: string;
  readonly value: string | number;
  readonly unit?: string;
  readonly detail?: string;
  readonly tone?: "strong" | "muted" | "accent" | "success" | "danger";
  readonly testId?: string;
}): ReactNode;

/** Two to four Stats side by side over an ink rule, a hairline between them; they wrap on a phone. */
export declare function Stats(props: {
  readonly children?: ReactNode;
}): ReactNode;

/** Cards, or any parts, in as many columns as fit `min` wide (sm 9rem, md 13rem, lg 19rem): one on a phone. */
export declare function Grid(props: {
  readonly children?: ReactNode;
  readonly min?: "sm" | "md" | "lg";
}): ReactNode;

/** A box ruled in a hairline, with an optional name and aside (a count, a date) over its content; `onPress` opens it. */
export declare function Card(props: {
  readonly title?: string;
  readonly aside?: ReactNode;
  readonly children?: ReactNode;
  readonly onPress?: () => void;
  readonly testId?: string;
}): ReactNode;

/** A short state in small capitals, such as "Done", "Overdue" or "PB", tinted by its tone. */
export declare function Badge(props: {
  readonly children?: ReactNode;
  readonly tone?: "neutral" | "accent" | "success" | "warning" | "danger";
}): ReactNode;

/** A table's column: the key of its cell in each row, its heading, and whether it reads as numbers at its end. */
export type TableColumn = {
  readonly key: string;
  readonly label: string;
  readonly align?: "start" | "end";
  readonly mono?: boolean;
};

/** A table's row: its id, and a cell (text or parts) for each column's key. */
export type TableRow = { readonly id: string } & Readonly<
  Record<string, ReactNode>
>;

/** Rows under a ruled head, for what the person compares across columns; `onRowPress` opens a row by its id. */
export declare function Table(props: {
  readonly columns: readonly TableColumn[];
  readonly rows: readonly TableRow[];
  readonly label: string;
  readonly onRowPress?: (id: string) => void;
  readonly testId?: string;
}): ReactNode;

/** One moment in a Timeline. */
export type TimelineItem = {
  readonly id: string;
  /** When, in words, such as when(run.date). */
  readonly when: string;
  readonly title: ReactNode;
  readonly detail?: ReactNode;
  readonly tone?: "ink" | "accent" | "success" | "danger";
};

/** Moments down a hairline, in the order given (newest first, usually), each with a mark, when and what. */
export declare function Timeline(props: {
  readonly items: readonly TimelineItem[];
  readonly testId?: string;
}): ReactNode;

/**
 * A panel at the window's edge (its foot on a phone) for a form or an item's detail, so the screen behind keeps its
 * place: its title, a close button, its content, and `actions` at its foot (Cancel, then a primary Save). Shown while
 * `open`; Escape, the close button and a click outside call `onClose`. Put a screen's add and edit forms in one.
 */
export declare function Sheet(props: {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
  readonly testId?: string;
}): ReactNode;

/** One choice in a Menu: `checked` ticks it (the unit in use); `tone: "danger"` for what removes. */
export type MenuItem = {
  readonly label: string;
  readonly onPress: () => void;
  readonly checked?: boolean;
  readonly tone?: "danger";
};

/**
 * Quieter choices behind one boxed icon button (an ellipsis unless `icon` says), such as units, sorting or delete
 * everything: they open under it and close on a choice, Escape or a click elsewhere. Settings belong here, not on the
 * screen.
 */
export declare function Menu(props: {
  readonly items: readonly MenuItem[];
  readonly label: string;
  readonly icon?: string;
  readonly testId?: string;
}): ReactNode;

// ---- Charts ----------------------------------------------------------------------------------------------------

/** A bar or a point of a chart: its label under the chart, its value, and whether it stands out in the accent. */
export type ChartPoint = {
  readonly label: string;
  readonly value: number;
  readonly highlight?: boolean;
};

/** What every chart takes: its points, what it shows for a screen reader, how a value reads, and how tall it is. */
export type ChartProps = {
  readonly data: readonly ChartPoint[];
  readonly label: string;
  /** Such as (v) => v.toFixed(1). */
  readonly format?: (value: number) => string;
  readonly height?: "sm" | "md" | "lg";
  readonly testId?: string;
};

/** Bars on an ink baseline, each value over its bar: the highlighted ones (this week, today) in the accent. */
export declare function BarChart(props: ChartProps): ReactNode;

/** A line in the accent over a soft wash, for a trend over time: the highest value at its top, labels under it. */
export declare function LineChart(props: ChartProps): ReactNode;

/** A small line with no labels beside a number, such as a Stat's trend. Needs two values or more. */
export declare function Sparkline(props: {
  readonly values: readonly number[];
  readonly label: string;
}): ReactNode;

/**
 * A calendar of days, a column a week, Monday on top, ending this week: each day filled in the accent by how much it
 * had (how far the person ran, how many pages they read). Days without an entry stay empty.
 */
export declare function Heatmap(props: {
  /** The days that had something, by date (YYYY-MM-DD); a date given twice adds up. */
  readonly days: readonly { readonly date: string; readonly value: number }[];
  /** How many weeks back, 26 unless said. */
  readonly weeks?: number;
  readonly label: string;
  readonly format?: (value: number) => string;
  readonly testId?: string;
}): ReactNode;

// ---- Words -----------------------------------------------------------------------------------------------------

/** A count and its noun, such as plural(1, "todo") "1 todo" and plural(3, "todo") "3 todos". */
export declare function plural(n: number, noun: string, many?: string): string;

/** A moment as the person's clock says it: "Today 14:05", "Yesterday", "12 Nov", "12 Nov 2025". */
export declare function when(at: string | number | Date): string;

/**
 * Today's date, YYYY-MM-DD by the person's clock, such as "2026-12-01"; the screen renders again when the day turns
 * over. Work out weeks and streaks from it rather than calling `new Date()` while rendering.
 */
export declare function useToday(): string;
