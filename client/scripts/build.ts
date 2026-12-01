// Builds the shell, the one renderer the web and the Mac app share: the shell's page (src/app/main.tsx) and the
// frame an app's screen runs in (src/frame/runtime.tsx), each bundled with its CSS into dist/build/ under a name that
// changes with its content, then index.html and frame.html that load them, and the public files beside them. The host
// serves dist/ (host/src/static.ts), Imp's cloud deploys it, and the Mac app carries it (desktop/build.ts).
//
// `--watch` builds again on every change, unminified, for development.
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  type BuildOptions,
  build,
  context,
  type Metafile,
  type Plugin,
} from "esbuild";

const CLIENT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(CLIENT, "dist");
const ICONS = path.join(CLIENT, "public", "assets", "icons");

const ENTRIES = {
  shell: "src/app/main.tsx",
  frame: "src/frame/runtime.tsx",
};

/**
 * `imp:icons`: every icon in public/assets/icons as its viewBox and its path, which the kit paints in `currentColor`,
 * so an icon takes its text's colour, and the frame (which has no origin to load a file with) draws it too.
 */
const icons: Plugin = {
  name: "imp-icons",
  setup(bundle) {
    bundle.onResolve({ filter: /^imp:icons$/ }, () => ({
      path: "icons",
      namespace: "imp-icons",
    }));
    bundle.onLoad({ filter: /.*/, namespace: "imp-icons" }, () => {
      const all: Record<string, { viewBox: string; d: string }> = {};

      // Each icon is one path (Phosphor's fill style, and Imp's own mark).
      for (const file of readdirSync(ICONS).filter((name) =>
        name.endsWith(".svg")
      )) {
        const svg = readFileSync(path.join(ICONS, file), "utf-8");

        all[file.slice(0, -4)] = {
          viewBox: /viewBox="([^"]+)"/.exec(svg)?.[1] ?? "0 0 256 256",
          d: /<path[^>]*\sd="([^"]+)"/.exec(svg)?.[1] ?? "",
        };
      }

      return {
        contents: `export default ${JSON.stringify(all)};`,
        loader: "js",
        watchFiles: readdirSync(ICONS).map((name) => path.join(ICONS, name)),
      };
    });
  },
};

const page = (title: string, head: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
${head}
    <title>${title}</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`;

/** The files a build wrote for an entry: its script and its stylesheet, by their path under dist/. */
function outputsOf(meta: Metafile, entry: string) {
  const files = Object.entries(meta.outputs).flatMap(([file, output]) =>
    output.entryPoint === entry ? [file, output.cssBundle ?? ""] : []
  );

  const under = (ext: string) =>
    path.relative(DIST, files.find((file) => file.endsWith(ext)) ?? "");

  return { js: `/${under(".js")}`, css: `/${under(".css")}` };
}

/**
 * The shell's policy: its own scripts only, and nothing reached but its own origin (the API is always the page's
 * origin, client/src/app/live.ts). Styles may be inline (React's style props), and images may be data addresses (an
 * attached image, before it is sent). The computer's screen is the host's own page, which in the Mac app is another
 * origin, so frames may be any web address here, and the Mac app narrows them to its host (desktop/main/serve.ts).
 */
const SHELL_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src 'self' https: http:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Writes the two pages, which name the build's files. */
function writePages(meta: Metafile) {
  const shell = outputsOf(meta, ENTRIES.shell);
  const frame = outputsOf(meta, ENTRIES.frame);

  writeFileSync(
    path.join(DIST, "index.html"),
    page(
      "Imp",
      `    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
    <meta http-equiv="Content-Security-Policy" content="${SHELL_POLICY}" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0d0d0d" media="(prefers-color-scheme: dark)" />
    <link rel="icon" href="/assets/icons/app/favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/assets/icons/app/icon-192.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="stylesheet" href="${shell.css}" />
    <script defer src="${shell.js}"></script>`
    )
  );
  // The frame runs an app's screen with no origin (the shell's iframe is sandboxed without allow-same-origin), and its
  // policy lets it load only the shell's own files: it reaches nothing but the bridge to the shell.
  writeFileSync(
    path.join(DIST, "frame.html"),
    page(
      "App",
      `    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:" />
    <link rel="stylesheet" href="${frame.css}" />
    <script defer src="${frame.js}"></script>`
    )
  );
}

const watch = process.argv.includes("--watch");

const options: BuildOptions = {
  absWorkingDir: CLIENT,
  entryPoints: Object.values(ENTRIES),
  outdir: DIST,
  entryNames: "build/[name]-[hash]",
  assetNames: "build/[name]-[hash]",
  bundle: true,
  // Classic scripts: the frame has no origin, and a module script from another origin needs CORS.
  format: "iife",
  target: ["chrome120", "safari17", "firefox120"],
  jsx: "automatic",
  minify: !watch,
  sourcemap: "linked",
  metafile: true,
  // The fonts and art stay files under /assets, which the stylesheets name.
  external: ["/assets/*"],
  define: {
    "process.env.NODE_ENV": JSON.stringify(
      watch ? "development" : "production"
    ),
  },
  logLevel: "info",
  plugins: [
    icons,
    {
      name: "imp-pages",
      setup(bundle) {
        bundle.onStart(() => {
          rmSync(path.join(DIST, "build"), { recursive: true, force: true });
        });
        bundle.onEnd(({ metafile }) => {
          if (metafile) {
            writePages(metafile);
          }
        });
      },
    },
  ],
};

rmSync(DIST, { recursive: true, force: true });

mkdirSync(DIST, { recursive: true });

cpSync(path.join(CLIENT, "public"), DIST, { recursive: true });

if (watch) {
  await (await context(options)).watch();
} else {
  await build(options);
}
