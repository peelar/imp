// Text in the design system's roles (look.css) and tones, the shell's and the apps' alike: a text takes its role and
// its tone by name, never a font, a size or a colour of its own.
import type { ReactNode } from "react";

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

export type Tone =
  | "strong"
  | "muted"
  | "faint"
  | "accent"
  | "danger"
  | "success";

/** The class a role takes in look.css. */
const ROLE: Record<TextRole, string> = {
  display: "t-display",
  title: "t-title",
  heading: "t-heading",
  subheading: "t-subheading",
  lead: "t-lead",
  body: "t-body",
  small: "t-small",
  label: "t-label",
  mono: "t-mono",
  code: "t-code",
};

export const roleClass = (role: TextRole) => ROLE[role];

/** The element a heading level or a block of text takes. */
const tagOf = (level: number | undefined) =>
  level === 1 ? "h1" : level === 2 ? "h2" : level === 3 ? "h3" : "p";

export function Text({
  children,
  role = "body",
  tone,
  italic = false,
  strike = false,
  lines,
  level,
  testId,
}: {
  readonly children?: ReactNode;
  readonly role?: TextRole;
  readonly tone?: Tone;
  readonly italic?: boolean;
  readonly strike?: boolean;
  readonly lines?: number;
  readonly level?: 1 | 2 | 3;
  readonly testId?: string;
}) {
  const Tag = tagOf(level);
  const classes = [
    "k-text",
    ROLE[role],
    tone ? `ink-${tone}` : "",
    italic ? "t-italic" : "",
    strike ? "t-strike" : "",
    lines ? "k-clamp" : "",
  ].filter(Boolean);

  return (
    <Tag
      className={classes.join(" ")}
      data-testid={testId}
      style={lines ? { WebkitLineClamp: lines } : undefined}
    >
      {children}
    </Tag>
  );
}

/**
 * A word in the display serif with Imp's script capital, as the shell writes its titles: the first letter in Pinyon
 * Script, the rest in Instrument Serif. A screen reader reads the word whole.
 */
export function Headline({
  children,
  size = "page",
  level = 1,
  testId,
}: {
  readonly children: string;
  readonly size?: "hero" | "page" | "section" | "bar";
  readonly level?: 1 | 2 | 3;
  readonly testId?: string;
}) {
  const Tag = level === 1 ? "h1" : level === 2 ? "h2" : "h3";

  return (
    <Tag className={`k-headline k-headline-${size}`} data-testid={testId}>
      <span className="t-initial">{children.slice(0, 1)}</span>
      {children.slice(1)}
    </Tag>
  );
}
