// The design system's rules, line by line: no font of its own, no colour of its own, no spacing in pixels. The shell's
// files follow them (`pnpm check`, scripts/design.ts, which takes them from here), and so does an app's screen, its
// app.tsx and app.css, which a preview checks (preview.ts): its look comes from the kit and the tokens, so every app
// reads as part of Imp, in light and dark.

/** A length in pixels that is spacing: 2px or more, not negative. */
const PIXELS = String.raw`(?<![-\d.])(?:[2-9]|\d{2,})(?:\.\d+)?px`;

/** What a rule refuses: `font`, `colour`, `spacing`, and for an app, `load`. */
export type LookRule = "font" | "colour" | "spacing" | "load";

/** The rules, each with the patterns of a line that breaks it, in a stylesheet or a component. */
const LOOK_RULES: readonly {
  readonly rule: LookRule;
  readonly patterns: readonly RegExp[];
}[] = [
  {
    rule: "font",
    // `font: var(--type-…)` is a text style's own font, for the elements Markdown makes, which take no class.
    patterns: [
      /^\s*(?:font-size|font-family|line-height|font-weight)\s*:/u,
      /^\s*font\s*:(?!\s*var\(--type-[\w-]+\)\s*;)/u,
      /\b(?:font|fontSize|fontFamily|lineHeight|fontWeight)\s*:\s*["'\u0060\d]/u,
    ],
  },
  {
    rule: "colour",
    patterns: [
      /#[\da-f]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|light-dark)\(/iu,
    ],
  },
  {
    rule: "spacing",
    // A declaration in a stylesheet, and a property of a style object, as a string or a bare number.
    patterns: [
      new RegExp(
        String.raw`^\s*(?:gap|row-gap|column-gap|padding|margin)[\w-]*\s*:[^;]*${PIXELS}`,
        "u"
      ),
      new RegExp(
        String.raw`\b(?:gap|padding|margin)\w*\s*:\s*["'\u0060][^"'\u0060]*${PIXELS}`,
        "u"
      ),
      /\b(?:gap|padding|margin)\w*\s*:\s*[1-9]\d*\b(?!\s*[%a-z])/u,
    ],
  },
];

/** What only an app's stylesheet may not do: load a file, which its frame can't, and the look would not hold. */
const LOADS = [/@import\b/iu, /\burl\(/iu, /@font-face\b/iu];

/** Whether a line is a comment, which may name anything. */
const isComment = (line: string) => /^\s*(?:\/\/|\/\*|\*)/u.test(line);

/** The rules a line breaks, in order; `app` adds what only an app's stylesheet may not do. */
export function lineBreaks(line: string, { app = false } = {}): LookRule[] {
  if (isComment(line)) {
    return [];
  }

  const broken = LOOK_RULES.flatMap(({ rule, patterns }) =>
    patterns.some((pattern) => pattern.test(line)) ? [rule] : []
  );

  return app && LOADS.some((pattern) => pattern.test(line))
    ? [...broken, "load"]
    : broken;
}

/** What an app's screen should do instead, for each rule, in the words the imp reads. */
const FOR_APPS: Readonly<Record<LookRule, string>> = {
  font: "sets a font: the kit's Text roles, Headline and Stat set the type",
  colour:
    "writes a colour: use a token, such as var(--ink-muted), var(--accent), var(--surface-soft) or var(--line-subtle)",
  spacing:
    "spaces in pixels: use a var(--space-…) token (xxs 2px, xs 4, sm 8, ms 12, md 16, lg 24, xl 32, xxl 48)",
  load: "loads a file, which the frame can't: use the kit's Icon and parts, and the tokens",
};

/**
 * Throws what an app's screen writes of a look of its own, by file and line: its app.tsx's style objects, and its
 * app.css, which may lay the screen out but takes its colours, type and spacing from the tokens.
 */
export function requireAppLook(
  id: string,
  files: { readonly "app.tsx": string; readonly "app.css"?: string }
) {
  const problems = (["app.tsx", "app.css"] as const).flatMap((name) =>
    (files[name] ?? "")
      .split("\n")
      .flatMap((line, index) =>
        lineBreaks(line, { app: name === "app.css" }).map(
          (rule) =>
            `apps/${id}/${name}:${String(index + 1)}: ${FOR_APPS[rule]}\n  ${line.trim()}`
        )
      )
  );

  if (problems.length > 0) {
    throw new Error(
      `The screen's look comes from the kit and the design tokens, so it reads as part of Imp in light and dark:\n${problems.join("\n")}`
    );
  }
}
