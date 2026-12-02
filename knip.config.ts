import type { KnipConfig } from "knip";

// Unused files, exports and dependencies (pnpm lint:knip). Knip finds a workspace's entries in its package.json
// scripts; these are the files that start in other ways.
/** Each workspace's scripts, which run by hand or from its package.json. */
const SCRIPTS = "scripts/*.ts";

export default {
  workspaces: {
    ".": {
      // The SDK is what an app's server.ts and app.tsx import, so its exports are its API.
      entry: [SCRIPTS, "sdk/app.ts", "sdk/kit.ts"],
      project: [SCRIPTS, "sdk/*.ts", "*.config.ts", "*.config.mjs"],
      // Ultracite's Stylelint config names its property order by package, and asks for the SCSS and Less syntaxes only
      // when a project has those files.
      // sdk/kit.ts declares the kit's React types for the agent's apps, against the client's React.
      ignoreDependencies: ["stylelint-config-idiomatic-order", "react"],
      ignoreUnresolved: ["postcss-scss", "postcss-less"],
    },
    host: {
      // host/machine/ and the bridge client are copied to the agent's machine and run there (src/machine/runtime.ts).
      entry: [
        SCRIPTS,
        "test/*.test.ts",
        "machine/*.ts",
        "src/machine/bridge-client.ts",
      ],
      project: ["src/**/*.ts", SCRIPTS, "test/*.ts", "machine/*.ts"],
      // The agent's template, which imports the SDK from the agent's workspace.
      ignore: ["src/studio/guide/starter/**"],
      // The egress tests make a certificate with the system's openssl.
      ignoreBinaries: ["openssl"],
    },
    cloud: {
      // Alchemy loads the stack, and the stack names the Worker's file. scripts/shipped.ts is run by hand.
      entry: ["alchemy.run.ts", "src/worker.ts", SCRIPTS, "test/*.test.ts"],
      project: ["*.ts", "src/**/*.ts", SCRIPTS, "test/*.ts"],
    },
    client: {
      // The two pages the build bundles (the shell and an app's frame), each app's screen and server code, which the
      // host builds and runs, the Mac app's main process and preload, and the walkthrough.
      entry: [
        "src/app/main.tsx",
        "src/frame/runtime.tsx",
        // The app kit: what an app's screen imports as @imp/app, which the frame hands it at run time.
        "src/kit/kit.ts",
        "apps/*/app.tsx",
        "apps/*/server.ts",
        // The recipes: whole apps the imp starts from (host/src/studio/guide), shipped in its guide.
        "recipes/*/app.tsx",
        "recipes/*/server.ts",
        "desktop/main/main.ts",
        "desktop/preload/preload.ts",
        "walkthrough/*.spec.ts",
      ],
      project: [
        "src/**/*.{ts,tsx}",
        "apps/*/*.{ts,tsx}",
        "recipes/*/*.{ts,tsx}",
        "scripts/*.ts",
        "desktop/*.ts",
        "walkthrough/*.ts",
      ],
      // macOS's own tools, which the Mac app's build and the Mac walkthrough run.
      ignoreBinaries: ["lipo", "sips", "iconutil", "screencapture"],
      // transcribe.cpp's prebuilt libraries, which desktop/build.ts links the Swift helper against by their folders.
      ignoreDependencies: [
        "@transcribe-cpp/darwin-arm64-metal",
        "@transcribe-cpp/darwin-x64-cpu",
      ],
    },
  },
} satisfies KnipConfig;
