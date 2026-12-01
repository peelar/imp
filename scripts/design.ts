// The shell's design system as a check (pnpm lint:design). The shell's look is its tokens (client/src/design/
// tokens.css), its text styles (client/src/design/look.css) and its controls and parts (client/src/kit/kit.css, blocks.css), as docs/design.md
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
import { lineBreaks } from "../host/src/studio/studio.ts";

/** The files that make the design system, the only ones that may write what the rules refuse, by their path in src/. */
const SYSTEM = new Set([
  "design/tokens.css",
  "design/look.css",
  "kit/kit.css",
  "kit/blocks.css",
]);

/** What a shell file should use instead, for each rule (the rules are the studio's, host/src/studio/look.ts). */
const SAYS = {
  font: "sets a font: use a text style from design/look.css",
  colour: "writes a colour: use a token from design/tokens.css",
  spacing:
    "spaces in pixels: use a var(--space-…) token from design/tokens.css",
  load: "loads a file",
} as const;

/** What one line of `file` breaks, as `<file>:<line>: <what>`. */
const lineProblems = (file: string, line: string, index: number) =>
  lineBreaks(line).map(
    (rule) => `client/src/${file}:${String(index + 1)}: ${SAYS[rule]}`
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
