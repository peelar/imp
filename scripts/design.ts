// The shell's design system as a check (pnpm lint:design). The shell's look is its tokens (client/src/design/
// tokens.css), its text styles (client/src/design/look.css) and its controls (client/src/kit/kit.css), as docs/design.md
// says. Every other stylesheet and component of the shell names them, and writes none of its own:
//
// 1. No font, size, line height or weight: a text takes a text style's class (`t-body`, `t-label`…).
// 2. No colour of its own (a hex, rgb(), hsl(), oklch() or light-dark()): a colour is a token, var(--ink…).
// 3. No gap, padding or margin in pixels: spacing is a var(--space-…) token. A hairline (1px) and a negative margin,
//    which aligns a control with the text beside it, are not spacing and stay.
//
// The apps under client/apps/ keep their own looks within the kit, and the walkthrough its own, so neither is checked.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** The files that make the design system, the only ones that may write what the rules refuse, by their path in src/. */
const SYSTEM = new Set(["design/tokens.css", "design/look.css", "kit/kit.css"]);

/** A length in pixels that is spacing: 2px or more, not negative. */
const PIXELS = String.raw`(?<![-\d.])(?:[2-9]|\d{2,})(?:\.\d+)?px`;

const RULES = [
  {
    // `font: var(--type-…)` is a text style's own font, for the elements Markdown makes, which take no class.
    patterns: [
      /^\s*(?:font-size|font-family|line-height|font-weight)\s*:/u,
      /^\s*font\s*:(?!\s*var\(--type-[\w-]+\)\s*;)/u,
      /\b(?:font|fontSize|fontFamily|lineHeight|fontWeight)\s*:\s*["'\u0060\d]/u,
    ],
    says: "sets a font: use a text style from design/look.css",
  },
  {
    patterns: [
      /#[\da-f]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|light-dark)\(/iu,
    ],
    says: "writes a colour: use a token from design/tokens.css",
  },
  {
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
    says: "spaces in pixels: use a var(--space-…) token from design/tokens.css",
  },
] as const;

/** Whether a line is a comment, which may name anything. */
const isComment = (line: string) => /^\s*(?:\/\/|\/\*|\*)/u.test(line);

/** What one line of `file` breaks, as `<file>:<line>: <what>`. */
const lineProblems = (file: string, line: string, index: number) =>
  isComment(line)
    ? []
    : RULES.flatMap(({ patterns, says }) =>
        patterns.some((pattern) => pattern.test(line))
          ? [`client/src/${file}:${index + 1}: ${says}`]
          : []
      );

/** What breaks the design system, as `<file>:<line>: <what>`, for the shell's files by their path in client/src/. */
export function designProblems(files: ReadonlyMap<string, string>): string[] {
  return [...files]
    .filter(([file]) => !SYSTEM.has(file))
    .flatMap(([file, source]) =>
      source
        .split("\n")
        .flatMap((line, index) => lineProblems(file, line, index))
    );
}

/** The shell's stylesheets and components: every .css and .tsx under client/src/. */
function readShell(root: string) {
  const files = new Map<string, string>();

  for (const entry of readdirSync(root, {
    recursive: true,
    encoding: "utf-8",
  })) {
    if (/\.(?:css|tsx)$/u.test(entry)) {
      files.set(
        entry.split(path.sep).join("/"),
        readFileSync(path.join(root, entry), "utf-8")
      );
    }
  }

  return files;
}

if (import.meta.main) {
  const files = readShell(
    path.join(import.meta.dirname, "..", "client", "src")
  );

  const found = designProblems(files);

  for (const problem of found) {
    console.error(problem);
  }

  if (found.length > 0) {
    process.exitCode = 1;
  } else {
    console.log(
      `The shell's ${files.size} stylesheets and components keep to the design system.`
    );
  }
}
