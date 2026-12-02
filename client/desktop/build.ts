// Builds the Mac app (docs/development.md, docs/install.md):
//
//   node desktop/build.ts                              desktop/out: the main process and preload, with the helper
//                                                      built on a Mac, to run with `electron desktop/out`; the page is
//                                                      client/dist, which scripts/build.ts writes
//   node desktop/build.ts --package <version> <out>    <out>/Imp.app, the whole app, ad-hoc signed; on macOS
//
// The main process and the preload are bundled with esbuild, Electron left out (it is the runtime). The Swift helper
// (native/*.swift) is compiled with swiftc into native/build/ImpHelper, linked against transcribe.cpp, the speech
// engine it runs downloaded models with: its C header is native/transcribe/transcribe.h, from the same release as the
// prebuilt libraries in @transcribe-cpp/darwin-arm64-metal and darwin-x64-cpu, which go into native/build/transcribe
// beside the helper, one universal library each.
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { compile, obj, str } from "@earendil-works/pi-schema";
import { build } from "esbuild";

const DESKTOP = import.meta.dirname;
const CLIENT = path.join(DESKTOP, "..");
const OUT = path.join(DESKTOP, "out");
const HELPER = path.join(DESKTOP, "native");
const TRANSCRIBE = path.join(HELPER, "transcribe");

/** Each of a Mac's architectures, by swiftc's name, with the package that has transcribe.cpp built for it. */
const ARCHES = [
  { arch: "arm64", engine: "@transcribe-cpp/darwin-arm64-metal" },
  { arch: "x86_64", engine: "@transcribe-cpp/darwin-x64-cpu" },
] as const;

const requireHere = createRequire(import.meta.url);

/** What a prebuilt transcribe.cpp says it was built from. */
const engineContract = compile(obj({ header_hash: str() }, { open: true }));

/** The folder of an architecture's prebuilt transcribe.cpp, once its header is the one the helper is built against. */
function engineFolder(name: string) {
  const folder = path.dirname(requireHere.resolve(`${name}/package.json`));

  const contract: unknown = JSON.parse(
    readFileSync(path.join(folder, "contract.json"), "utf-8")
  );

  const header = readFileSync(
    path.join(TRANSCRIBE, "transcribe.abihash"),
    "utf-8"
  ).trim();

  if (!engineContract.check(contract)) {
    throw new Error(
      `${name} has no contract.json saying what it was built from.`
    );
  }

  const built = contract.header_hash;

  if (built !== header) {
    throw new Error(
      `${name} was built from another transcribe.h than native/transcribe: update both to the same release.`
    );
  }

  return folder;
}

/** transcribe.cpp's libraries, each made universal where both architectures have it, ad-hoc signed. */
function engine(built: string) {
  const out = path.join(built, "transcribe");
  const folders = ARCHES.map(({ engine: name }) => engineFolder(name));

  const names = new Set(
    folders.flatMap((folder) =>
      readdirSync(folder).filter((name) => name.endsWith(".dylib"))
    )
  );

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  for (const name of names) {
    const slices = folders.flatMap((folder) =>
      existsSync(path.join(folder, name)) ? [path.join(folder, name)] : []
    );

    const file = path.join(out, name);

    // Metal's library is only built for Apple silicon.
    if (slices.length === 1) {
      cpSync(slices[0] ?? "", file);
    } else {
      execFileSync("lipo", ["-create", "-output", file, ...slices]);
    }

    execFileSync("codesign", ["--force", "--sign", "-", file]);
  }

  // transcribe.cpp's licence, and those of what it is built from, go with it.
  cpSync(path.join(folders[0] ?? "", "licenses"), path.join(out, "licenses"), {
    recursive: true,
  });

  return out;
}

async function bundle(version: string) {
  rmSync(OUT, { recursive: true, force: true });
  await build({
    entryPoints: { main: path.join(DESKTOP, "main", "main.ts") },
    outdir: OUT,
    outExtension: { ".js": ".mjs" },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    external: ["electron"],
    sourcemap: true,
    logLevel: "warning",
  });
  // A sandboxed preload must be one CommonJS file.
  await build({
    entryPoints: { preload: path.join(DESKTOP, "preload", "preload.ts") },
    outdir: OUT,
    outExtension: { ".js": ".cjs" },
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["electron"],
    logLevel: "warning",
  });
  writeFileSync(
    path.join(OUT, "package.json"),
    `${JSON.stringify({ name: "imp", productName: "Imp", version, type: "module", main: "main.mjs" }, undefined, 2)}\n`
  );
}

/**
 * The Swift helper, for both of a Mac's architectures, and transcribe.cpp's libraries in `transcribe/` beside it,
 * where it finds them at run time; null where there is no swiftc.
 */
function helper() {
  if (process.platform !== "darwin") {
    return null;
  }

  const built = path.join(HELPER, "build");

  const sources = readdirSync(HELPER).flatMap((name) =>
    name.endsWith(".swift") ? [path.join(HELPER, name)] : []
  );

  mkdirSync(built, { recursive: true });

  const engineDir = engine(built);

  const slices = ARCHES.map(({ arch, engine: name }) => {
    const out = path.join(built, `ImpHelper-${arch}`);

    execFileSync(
      "xcrun",
      [
        "swiftc",
        "-O",
        "-target",
        `${arch}-apple-macos13.0`,
        "-import-objc-header",
        path.join(TRANSCRIBE, "transcribe.h"),
        "-L",
        engineFolder(name),
        "-ltranscribe",
        "-Xlinker",
        "-rpath",
        "-Xlinker",
        "@executable_path/transcribe",
        "-o",
        out,
        ...sources,
      ],
      { stdio: "inherit" }
    );

    return out;
  });

  const file = path.join(built, "ImpHelper");

  execFileSync("lipo", ["-create", "-output", file, ...slices]);

  return { file, engine: engineDir };
}

/** The app's icon, as macOS takes it, from the 1024-point icon, plus its temp directory to clean up after packaging. */
function icon() {
  const dir = mkdtempSync(path.join(tmpdir(), "imp-icon-"));
  const set = path.join(dir, "Imp.iconset");

  const source = path.join(
    CLIENT,
    "public",
    "assets",
    "icons",
    "app",
    "icon-1024.png"
  );

  mkdirSync(set);

  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const name =
        scale === 1
          ? `icon_${size}x${size}.png`
          : `icon_${size}x${size}@2x.png`;

      execFileSync(
        "sips",
        [
          "-z",
          String(size * scale),
          String(size * scale),
          source,
          "--out",
          path.join(set, name),
        ],
        { stdio: "ignore" }
      );
    }
  }

  const icns = set.replace(/\.iconset$/, ".icns");

  execFileSync("iconutil", ["-c", "icns", set, "-o", icns]);

  return { icns, dir };
}

async function pack(version: string, out: string) {
  if (process.platform !== "darwin") {
    throw new Error("The Mac app is packaged on macOS.");
  }

  const dist = path.join(CLIENT, "dist");

  if (!existsSync(path.join(dist, "index.html"))) {
    throw new Error("Build the shell first: node scripts/build.ts.");
  }

  cpSync(dist, path.join(OUT, "renderer"), {
    recursive: true,
    filter: (file) => !file.endsWith(".map"),
  });

  const helperFile = helper();
  const builtIcon = icon();
  const { packager } = await import("@electron/packager");

  let made: string | undefined;

  try {
    [made] = await packager({
      dir: OUT,
      out,
      name: "Imp",
      executableName: "Imp",
      platform: "darwin",
      arch: "universal",
      appVersion: version,
      appBundleId: "dev.imp.app",
      appCategoryType: "public.app-category.productivity",
      // The .icns for macOS before 26, and Imp.icon (Icon Composer), which macOS 26 draws in its own light.
      icon: [builtIcon.icns, path.join(DESKTOP, "Imp.icon")],
      overwrite: true,
      asar: true,
      prune: false,
      extraResource: helperFile ? [helperFile.file, helperFile.engine] : [],
      // The universal merge refuses a binary that is the same in both architectures' builds unless it is named here:
      // Metal's library, which exists only for Apple silicon and is never loaded on Intel.
      osxUniversal: {
        x64ArchFiles: "Contents/Resources/transcribe/libggml-metal.dylib",
      },
      extendInfo: {
        NSMicrophoneUsageDescription:
          "Imp listens when you dictate a message, and records your side of a meeting you ask it to.",
        NSSpeechRecognitionUsageDescription:
          "Imp turns what you dictate, and the meetings you record, into words on this Mac.",
        NSAudioCaptureUsageDescription:
          "Imp records the other side of a meeting you ask it to, from what this Mac plays.",
        LSMinimumSystemVersion: "13.0",
        CFBundleURLTypes: [
          {
            CFBundleURLName: "dev.imp.app",
            CFBundleURLSchemes: ["imp"],
          },
        ],
      },
    });
  } finally {
    rmSync(builtIcon.dir, { recursive: true, force: true });
  }

  if (!made) {
    throw new Error("The packager made no app.");
  }

  const app = path.join(out, "Imp.app");

  rmSync(app, { recursive: true, force: true });
  cpSync(path.join(made, "Imp.app"), app, {
    recursive: true,
    verbatimSymlinks: true,
  });
  rmSync(made, { recursive: true, force: true });
  // Ad-hoc: no Apple Developer ID. curl does not quarantine what it downloads, so the installer's copy opens. The
  // helpers and frameworks inside are signed before the app that holds them; --deep does not reach Resources, where
  // the Swift helper and its libraries are.
  const resources = path.join(app, "Contents", "Resources");
  const engineDir = path.join(resources, "transcribe");

  const inResources = [
    ...(existsSync(engineDir)
      ? readdirSync(engineDir).flatMap((name) =>
          name.endsWith(".dylib") ? [path.join(engineDir, name)] : []
        )
      : []),
    ...(existsSync(path.join(resources, "ImpHelper"))
      ? [path.join(resources, "ImpHelper")]
      : []),
  ];

  for (const file of inResources) {
    execFileSync("codesign", ["--force", "--sign", "-", file]);
  }

  execFileSync(
    "codesign",
    ["--force", "--deep", "--sign", "-", "--timestamp=none", app],
    { stdio: "inherit" }
  );

  return app;
}

const [flag, version = "0.0.0", out = ""] = process.argv.slice(2);

await bundle(version);

if (flag === "--package") {
  console.log(await pack(version, path.resolve(out)));
} else if (process.platform === "darwin") {
  helper();
}
