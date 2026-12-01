import { defineConfig, type OxlintOverride } from "oxlint";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import jsPlugins, { jsPluginSettings } from "ultracite/oxlint/js-plugins";
import playwright from "ultracite/oxlint/playwright";
import react from "ultracite/oxlint/react";

// Ultracite's core, anti-slop, React and JS-plugin policy (GitHub, SonarJS, React Doctor), with the limits and style
// decisions of peelar/factory and peelar/cli; landmines' rules against the shortcuts an agent takes to get a green
// check; and Imp's own rules for the Mac app (scripts/electron-rules.ts). It covers every TypeScript file: the host,
// the SDK, the apps, the shell and its kit, the Mac app, the walkthrough, the cloud and the tools' configs.
const NO_NODE = {
  group: ["electron", "electron/*", "node:*"],
  message:
    "The renderer runs in a sandboxed page with no Node and no Electron. Ask the Mac app through `window.imp` (client/src/app/native.ts), or the host through its API.",
};

/** One import pattern a file in the page may not use, and what to do instead. */
type Restricted = {
  readonly regex: string;
  readonly message: string;
  readonly allowTypeImports?: boolean;
};

/** What a file in the page may not import: Node and Electron, and whatever its layer adds. */
const inPage = (
  ...more: readonly Restricted[]
): NonNullable<
  NonNullable<OxlintOverride["rules"]>["no-restricted-imports"]
> => ["error", { patterns: [NO_NODE, ...more] }];

/**
 * Which feature (client/src/features/<name>) shows which other inside itself, as Settings shows the computer's and the
 * Mac's sections. No other feature reaches another; docs/architecture.md says why the folders are drawn this way.
 */
const FEATURES = {
  apps: [],
  chat: [],
  computer: [],
  home: [],
  mac: [],
  onboarding: ["computer"],
  settings: ["apps", "computer", "mac"],
} satisfies Readonly<Record<string, readonly string[]>>;

/** The renderer's layers: kit, design and frame stand alone, app/ stands under the features, and features apart. */
function layers(): OxlintOverride[] {
  const above = {
    regex: String.raw`^(\.\./)+(app|features)/`,
    message:
      "The kit, the design system and the frame stand on their own: the shell and every app's screen are built from them, never the other way. Pass what it needs in as props.",
  };

  const features = Object.entries(FEATURES).map(([name, shows]) => ({
    files: [`client/src/features/${name}/**`],
    rules: {
      "no-restricted-imports": inPage({
        regex: String.raw`^\.\./(${Object.keys(FEATURES)
          .filter(
            (other) => other !== name && !new Set<string>(shows).has(other)
          )
          .join("|")})/`,
        message: `The ${name} feature doesn't reach another feature. Move what both need to client/src/app/ or the kit, or, when ${name} shows the other inside itself, add it to FEATURES in oxlint.config.ts.`,
      }),
    },
  }));

  return [
    {
      files: [
        "client/src/kit/**",
        "client/src/design/**",
        "client/src/frame/**",
      ],
      rules: { "no-restricted-imports": inPage(above) },
    },
    {
      // Only the page's entry and its layout put the features on the page; the rest of app/ is what they stand on.
      files: ["client/src/app/**"],
      excludeFiles: ["client/src/app/{main,app,page,columns}.tsx"],
      rules: {
        "no-restricted-imports": inPage({
          regex: String.raw`^(\.\./)+features/`,
          allowTypeImports: true,
          message:
            "client/src/app/ is what the features stand on: only its layout (main, app, page, columns) puts them on the page. Move what this needs from the feature into app/.",
        }),
      },
    },
    ...features,
  ];
}

export default defineConfig({
  env: { browser: false, node: true },
  extends: [core, antiSlop, react, jsPlugins, playwright],
  options: { typeAware: true },
  settings: jsPluginSettings,
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "node_modules/**",
    "host/data/**",
    // The agent's template: it imports the SDK from where the agent's workspace keeps it, not from this repository.
    "host/src/studio/guide/starter/**",
  ],
  jsPlugins: [
    ...antiSlop.jsPlugins,
    ...jsPlugins.jsPlugins,
    { name: "landmines", specifier: "@interfere/landmines" },
    { name: "imp-electron", specifier: "./scripts/electron-rules.ts" },
  ],
  overrides: [
    {
      // node:test's test() returns a promise the runner collects; nobody awaits it.
      files: ["**/*.test.ts"],
      rules: { "typescript/no-floating-promises": "off" },
    },
    ...(core.overrides ?? []),
    ...(jsPlugins.overrides ?? []),
    ...(playwright.overrides ?? []),
    {
      // React's hook rules are for React: the host's, the cloud's and the tools' `use` is not a hook.
      files: [
        "host/**",
        "cloud/**",
        "scripts/**",
        "sdk/app.ts",
        "client/desktop/**",
        "client/apps/*/server.ts",
        "client/recipes/*/server.ts",
      ],
      rules: { "react-hooks/rules-of-hooks": "off" },
    },
    {
      // The shell, its kit, the frame and the apps' screens run in a page: a browser's, or the Mac app's sandboxed one.
      files: [
        "client/src/**",
        "client/apps/*/app.tsx",
        "client/recipes/*/app.tsx",
      ],
      env: { browser: true, node: false },
      rules: { "no-restricted-imports": inPage() },
    },
    ...layers(),
    {
      // The Mac app's main process and preload, which run while the app is open. Its build script (client/desktop/
      // build.ts) runs before, where waiting is fine, so it is outside these folders.
      files: ["client/desktop/{main,preload}/*.ts"],
      rules: {
        "imp-electron/web-preferences": "error",
        "imp-electron/no-sync-ipc": "error",
        "imp-electron/no-blocking-main": "error",
        "imp-electron/open-external": "error",
        "imp-electron/ipc-sender": "error",
        "imp-electron/preload-bridge": "error",
        "imp-electron/guarded-navigation": "error",
      },
    },
    {
      // The walkthrough's two stand-ins for states a test host can't reach (the file says which, and why).
      files: ["client/walkthrough/stand-ins.ts"],
      rules: { "landmines/no-test-doubles": "off" },
    },
    {
      // The frame has no origin and its CSP allows blob: scripts only: a screen's script, which the shell hands it,
      // runs as a <script> of a blob URL, so nothing evaluates a string (no eval, no new Function).
      files: ["client/src/frame/runtime.tsx"],
      rules: { "github/no-dynamic-script-tag": "off" },
    },
    {
      // The computer's screen is the host's own page (host/src/computer/screen.html), and it needs its origin: the
      // cloud takes its WebSocket only from its own pages. A sandbox with allow-same-origin would hold nothing back.
      // An app's screen, which is not Imp's, runs sandboxed with no origin (app-frame.tsx), where this rule applies.
      files: ["client/src/features/computer/computer.tsx"],
      rules: { "react/iframe-missing-sandbox": "off" },
    },
    {
      // `useRead<T>` is the app kit's typed read: an app names the type its server.ts answers, as GUIDE.md shows.
      files: ["sdk/kit.ts", "client/src/kit/data.tsx"],
      rules: { "typescript/no-unnecessary-type-parameters": "off" },
    },
    {
      // Electron's preload and Playwright's config are default exports or scripts by their loaders' contract.
      files: ["client/playwright.config.ts", "scripts/electron-rules.ts"],
      rules: { "import/no-default-export": "off" },
    },
    {
      // Tool configs, an app's server code and screen, the cloud's Worker and its Alchemy stack are default exports by their
      // loaders' contract (see sdk/app.ts, and Cloudflare's and Alchemy's module formats).
      files: [
        "*.config.ts",
        "client/apps/*/server.ts",
        "client/recipes/*/server.ts",
        "client/apps/*/app.tsx",
        "client/recipes/*/app.tsx",
        "cloud/src/worker.ts",
        "cloud/alchemy.run.ts",
      ],
      rules: { "import/no-default-export": "off" },
    },
  ],
  rules: {
    // Hoisted function declarations are the house style (helpers sit below their callers), so keep them.
    "eslint/func-style": "off",
    // Same style decisions as peelar/factory and peelar/cli.
    "eslint/func-names": "off",
    "eslint/no-shadow": "off",
    "eslint/no-use-before-define": "off",
    "eslint/prefer-named-capture-group": "off",
    "eslint/require-unicode-regexp": "off",
    "eslint/require-await": "off",
    "eslint/sort-keys": "off",
    // A `.catch()` handler types its parameter `unknown`, and anti-slop lets only a parameter named `cause` be that.
    "unicorn/catch-error-name": ["error", { ignore: ["^cause$"] }],
    // Nothing here runs in a browser: every postMessage is to or from a worker thread, which has no origin.
    "unicorn/require-post-message-target-origin": "off",
    "unicorn/consistent-function-scoping": "off",
    "unicorn/no-await-expression-member": "off",
    "unicorn/prefer-ternary": "off",
    "unicorn/no-array-sort": "off",
    "promise/avoid-new": "off",
    "promise/prefer-await-to-callbacks": "off",
    "node/callback-return": "off",
    "typescript/strict-boolean-expressions": "off",
    "import/consistent-type-specifier-style": "off",
    // pi-durable docs must be JSON objects; only type aliases get the implicit index signature that needs, interfaces do not.
    "typescript/consistent-type-definitions": ["error", "type"],
    // Type-aware exhaustiveness replaces redundant default branches.
    "default-case": "off",
    "typescript/consistent-type-imports": [
      "error",
      {
        prefer: "type-imports",
        fixStyle: "inline-type-imports",
        disallowTypeAnnotations: false,
      },
    ],
    // SonarJS rules (js-plugins) that fight a decision this codebase made on purpose:
    // - `?:` with `| undefined` is not redundant under exactOptionalPropertyTypes (tsconfig.json).
    "sonarjs/no-redundant-optional": "off",
    // - `undefined` is how the code says absent, everywhere; null is only what JSON carries.
    "sonarjs/no-undefined-assignment": "off",
    // - An object's keys go in the order of their meaning, not shorthand first.
    "sonarjs/shorthand-property-grouping": "off",
    // - The host serves and reaches the agent's machine on loopback, over plain HTTP, by design (docs/security.md).
    "sonarjs/no-hardcoded-ip": "off",
    "sonarjs/no-clear-text-protocols": "off",
    // - Imp runs the person's own tools (git, ssh, codesign) by name, as their shell would.
    "sonarjs/no-os-command-from-path": "off",
    // - A union of three literals is a closed set of choices, not a type to refactor.
    "sonarjs/max-union-size": "off",
    // - React components are PascalCase functions.
    "sonarjs/function-name": ["error", { format: "^[_a-zA-Z][a-zA-Z0-9]*$" }],
    // landmines' correctness and suspicious rules: a test that fakes what it tests, sleeps, retries or races a
    // deadline passes today and lies tomorrow. Its restriction rules (no prose comments, test placement) are not ours.
    "landmines/no-conditional-expect": "error",
    "landmines/no-silent-catch": "error",
    "landmines/no-test-doubles": "error",
    "landmines/no-fixed-sleep": "error",
    "landmines/no-unsignaled-poll": "error",
    "landmines/no-shared-signal": "error",
    "landmines/no-flake-masking": "error",
    "landmines/no-parameter-branch": "error",
    "landmines/no-imported-mutation": "error",
    "landmines/no-elapsed-time-bound": "error",
    "landmines/no-cold-import-in-test": "error",
    "landmines/no-inline-hex-encoding": "error",
    // The anti-slop limits.
    complexity: ["error", 20],
    "import/no-default-export": "error",
    "max-depth": ["error", 3],
    "max-lines": [
      "error",
      { max: 500, skipBlankLines: true, skipComments: true },
    ],
    "max-lines-per-function": [
      "error",
      { max: 100, skipBlankLines: true, skipComments: true },
    ],
    "max-params": ["error", 3],
    "oxc/no-accumulating-spread": "error",
    "sonarjs/cognitive-complexity": ["error", 15],
    "typescript/await-thenable": "error",
    "typescript/no-floating-promises": ["error", { ignoreVoid: false }],
    "typescript/no-misused-promises": "error",
    "typescript/no-unnecessary-type-parameters": "error",
    "typescript/no-unsafe-type-assertion": "error",
  },
});
