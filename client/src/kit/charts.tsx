// The kit's charts: bars, a line, a sparkline and a calendar of days, drawn in the catalogue's look. Ink for what is
// shown, the accent for what stands out, labels in mono capitals; their colours are the tokens' (blocks.css), so a
// chart follows light and dark like every other part. A screen passes numbers and words, never a colour or a size.
import { type ReactNode, useId, useMemo } from "react";
import { isoDay, useToday } from "./words.ts";

/** A number as a chart's label says it, unless the screen says how. */
const plain = (value: number) =>
  Number.isInteger(value)
    ? value.toLocaleString("en-GB")
    : value.toLocaleString("en-GB", { maximumFractionDigits: 1 });

/** One bar or point: its label under the chart, its value, and whether it stands out in the accent. */
export type ChartPoint = {
  readonly label: string;
  readonly value: number;
  readonly highlight?: boolean;
};

type ChartProps = {
  readonly data: readonly ChartPoint[];
  /** What the chart shows, for a screen reader: "Kilometres a week". */
  readonly label: string;
  /** How a value reads, such as (v) => `${v.toFixed(1)} km`. */
  readonly format?: (value: number) => string;
  readonly height?: "sm" | "md" | "lg";
  readonly testId?: string;
};

/** The largest value, and never 0, so an empty chart still has a scale. */
const top = (data: readonly ChartPoint[]) =>
  Math.max(0, ...data.map((point) => point.value)) || 1;

/**
 * Bars on an ink baseline, each with its value over it and its label under it. The highlighted bars, such as this
 * week's, are the accent's; the rest are ink.
 */
export function BarChart({
  data,
  label,
  format = plain,
  height = "md",
  testId,
}: ChartProps) {
  const most = top(data);
  const values = data.length <= 14;

  return (
    <figure
      aria-label={label}
      className={`k-chart k-chart-${height}`}
      data-testid={testId}
    >
      <div className="k-bars">
        {data.map((point) => (
          <div className="k-bar-column" key={point.label}>
            <div className="k-bar-track">
              {values && point.value > 0 && (
                <span
                  className={`k-bar-value${point.highlight ? " k-bar-value-on" : ""}`}
                >
                  {format(point.value)}
                </span>
              )}
              <div
                className={`k-bar${point.highlight ? " k-bar-on" : ""}`}
                style={{ height: `${(point.value / most) * 100}%` }}
                data-tip={`${point.label}: ${format(point.value)}`}
              />
            </div>
            <span className="k-chart-label">{point.label}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

const VIEW_W = 100;
const VIEW_H = 40;

/** Room over the line's highest point for its label, and under its lowest for the stroke, in the view's units. */
const HEAD = 12;
const FOOT = 2;
const BOX_H = HEAD + VIEW_H + FOOT;

/** The points of a line through `values` across the chart's box, the lowest on the floor. */
function linePoints(values: readonly number[]) {
  const high = Math.max(...values);
  const low = Math.min(0, ...values);
  const span = high - low || 1;
  const step = values.length > 1 ? VIEW_W / (values.length - 1) : 0;

  return values.map((value, index) => ({
    x: values.length > 1 ? index * step : VIEW_W / 2,
    y: VIEW_H - ((value - low) / span) * VIEW_H,
  }));
}

const path = (points: readonly { x: number; y: number }[]) =>
  points.map(({ x, y }, index) => `${index ? "L" : "M"}${x},${y}`).join(" ");

/**
 * A line in the accent over a soft wash, the first, middle and last labels under it, the highest value at its top and
 * the latest at its end.
 */
export function LineChart({
  data,
  label,
  format = plain,
  height = "md",
  testId,
}: ChartProps) {
  const id = useId();

  if (data.length === 0) {
    return null;
  }

  const points = linePoints(data.map((point) => point.value));
  const last = points.at(-1) ?? { x: 0, y: 0 };
  const line = path(points);
  const area = `${line} L${last.x},${VIEW_H} L${points[0]?.x ?? 0},${VIEW_H} Z`;
  const middle = data[Math.floor((data.length - 1) / 2)];

  const labels = [
    data[0],
    ...(data.length > 2 ? [middle] : []),
    data.length > 1 ? data.at(-1) : undefined,
  ].flatMap((point) => (point ? [point.label] : []));

  return (
    <figure
      aria-label={label}
      className={`k-chart k-chart-${height}`}
      data-testid={testId}
    >
      <div className="k-line-box">
        <span className="k-line-top">{format(top(data))}</span>
        <svg
          aria-hidden="true"
          className="k-line"
          preserveAspectRatio="none"
          viewBox={`0 ${-HEAD} ${VIEW_W} ${BOX_H}`}
        >
          <defs>
            <linearGradient id={`${id}-wash`} x1="0" x2="0" y1="0" y2="1">
              <stop className="k-line-wash-top" offset="0" />
              <stop className="k-line-wash-foot" offset="1" />
            </linearGradient>
          </defs>
          <path className="k-line-area" d={area} fill={`url(#${id}-wash)`} />
          <path className="k-line-path" d={line} />
        </svg>
        <span
          className="k-line-end"
          style={{ top: `${((last.y + HEAD) / BOX_H) * 100}%` }}
        />
      </div>
      <div className="k-line-labels">
        {labels.map((text, index) => (
          <span className="k-chart-label" key={`${text}-${String(index)}`}>
            {text}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** A small line beside a number, such as the last weeks' trend: no labels, its last point marked. */
export function Sparkline({
  values,
  label,
}: {
  readonly values: readonly number[];
  readonly label: string;
}) {
  if (values.length < 2) {
    return null;
  }

  const points = linePoints(values);
  const last = points.at(-1) ?? { x: 0, y: 0 };

  return (
    <svg
      aria-label={label}
      className="k-sparkline"
      preserveAspectRatio="none"
      role="img"
      viewBox={`-2 -3 ${VIEW_W + 4} ${VIEW_H + 6}`}
    >
      <path className="k-line-path" d={path(points)} />
      <circle className="k-sparkline-end" cx={last.x} cy={last.y} r="3" />
    </svg>
  );
}

/** A day's date as YYYY-MM-DD, in the person's own time zone. */
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** The weeks shown, Monday first, ending with this one: each a column of seven days. */
function weeksUntil(today: Date, count: number) {
  const monday = new Date(today);

  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));

  return Array.from({ length: count }, (_week, week) =>
    Array.from({ length: 7 }, (_day, day) => {
      const at = new Date(monday);

      at.setDate(monday.getDate() - (count - 1 - week) * 7 + day);

      return at;
    })
  );
}

/** How strongly a day is filled, 0 to 4, by its value against the most any day had. */
const levelOf = (value: number, most: number) =>
  value <= 0 ? 0 : Math.min(4, Math.ceil((value / most) * 4));

/**
 * A calendar of days, a column a week and Monday on top, ending this week: each day filled in the accent by how much
 * it had, such as how far the person ran. Days after today are left out.
 */
export function Heatmap({
  days,
  weeks = 26,
  label,
  format = plain,
  testId,
}: {
  /** The days that had something, each by its date (YYYY-MM-DD). */
  readonly days: readonly { readonly date: string; readonly value: number }[];
  readonly weeks?: number;
  readonly label: string;
  readonly format?: (value: number) => string;
  readonly testId?: string;
}) {
  const todayKey = useToday();
  const today = useMemo(() => new Date(`${todayKey}T12:00`), [todayKey]);
  const totals = new Map<string, number>();

  for (const { date, value } of days) {
    totals.set(date, (totals.get(date) ?? 0) + value);
  }

  const most = Math.max(0, ...totals.values()) || 1;
  const columns = weeksUntil(today, weeks);

  const months: ReactNode[] = columns.map((column, index) => {
    const [first] = column;
    const before = columns[index - 1]?.[0];

    return first && (!before || before.getMonth() !== first.getMonth()) ? (
      <span className="k-heat-month" key={isoDay(first)}>
        {MONTHS[first.getMonth()]}
      </span>
    ) : (
      <span key={isoDay(first ?? today)} />
    );
  });

  return (
    <figure
      aria-label={label}
      className="k-heat"
      data-testid={testId}
      style={{
        gridTemplateColumns: `repeat(${String(weeks)}, minmax(0, 1.125rem))`,
      }}
    >
      {months}
      {columns.map((column) => (
        <div className="k-heat-week" key={isoDay(column[0] ?? today)}>
          {column.map((at) => {
            const key = isoDay(at);
            const value = totals.get(key) ?? 0;

            return key > todayKey ? (
              <span className="k-heat-day k-heat-later" key={key} />
            ) : (
              <span
                className={`k-heat-day k-heat-${String(levelOf(value, most))}`}
                key={key}
                data-tip={`${at.getDate()} ${MONTHS[at.getMonth()] ?? ""}: ${value > 0 ? format(value) : "nothing"}`}
              />
            );
          })}
        </div>
      ))}
    </figure>
  );
}
