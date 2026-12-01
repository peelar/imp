// The imp's look at its own preview: pictures of the app's screen as the person will see it, taken in a browser on the
// imp's computer. The host writes the frame's files there once a build (the runtime the shell's frame runs, its
// stylesheet, fonts and art), then a page that loads the draft's screen into that runtime and stands in for the shell:
// it answers each of the screen's reads from the draft, as the shell would, and refuses its writes. agent-browser opens
// the page headless, in a session of its own beside the imp's browser, and shoots it at a desktop's size in light and a
// phone's in dark. A preview needs none of this: when the computer can't take pictures, the imp hears why.
import type { Context } from "@earendil-works/chord/context";
import type { RemoteExecutionEnv } from "@earendil-works/pi-env";
import {
  arr,
  compile,
  int,
  lit,
  obj,
  opt,
  str,
  unknown,
} from "@earendil-works/pi-schema";
import type { Json } from "../../../sdk/app.ts";
import { json } from "../apps/apps.ts";

/** What the pictures need of the imp's computer. */
export type PictureFiles = Pick<
  RemoteExecutionEnv,
  "exec" | "writeFile" | "createDir" | "readBinaryFile"
>;

export type PicturesOptions = {
  /** The imp's computer, the current one. */
  readonly files: () => PictureFiles;
  readonly context: Context;
  /** A file of the client's build by its path there, such as "/frame.html"; undefined when the build has none. */
  readonly clientFile: (path: string) => Promise<Uint8Array | undefined>;
  /** Answers one of the screen's reads from the version the shell shows: the draft. */
  readonly read: (
    id: string,
    name: string,
    args: readonly Json[]
  ) => Promise<Json>;
};

/** A picture for the model: a PNG, base64, and what it shows. */
type Picture = {
  readonly caption: string;
  readonly data: string;
  readonly mimeType: "image/png";
};

/** The pictures, or why there are none. */
export type Pictures =
  | { readonly ok: true; readonly pictures: readonly Picture[] }
  | { readonly ok: false; readonly why: string };

/** agent-browser's session for the pictures: its own headless Chrome, not the imp's on the screen. */
const SESSION = "imp-look";

/** What the imp's commands run with that would put this browser on the screen, in the imp's profile (agentd.ts). */
const AGENT_ONLY = [
  "AGENT_BROWSER_PROFILE",
  "AGENT_BROWSER_CAPTURE",
  "AGENT_BROWSER_HEADED",
  "DISPLAY",
];

/** The longest a set of pictures may take before the imp hears there are none. */
const LIMIT_MS = 60_000;

/** A size the person sees an app at, and the scheme it is shot in. */
type Shot = {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly scheme: "light" | "dark";
  readonly caption: string;
};

/** The Mac app's window, in light, and a phone, in dark. */
const DESKTOP: Shot = {
  file: "desktop.png",
  width: 1280,
  height: 800,
  scale: 1,
  scheme: "light",
  caption: "On a desktop, 1280×800, light",
};

const PHONE: Shot = {
  file: "phone.png",
  width: 390,
  height: 844,
  scale: 2,
  scheme: "dark",
  caption: "On a phone, 390×844, dark",
};

/** What agent-browser prints with --json. */
const printed = compile(
  obj(
    {
      success: lit(true),
      data: opt(obj({ result: opt(unknown()) }, { open: true })),
    },
    { open: true }
  )
);

/** What the page's stand-in for the shell kept since it was last asked. */
const taken = compile(
  obj({
    reads: arr(obj({ id: int(), name: str(), args: arr(json) })),
    failed: arr(str()),
  })
);

const isText = compile(str()).check;

/** An answer to one of the screen's reads, as the page hands it to the frame. */
type ReadAnswer =
  | { readonly id: number; readonly value: Json }
  | { readonly id: number; readonly why: string };

/** JSON as a script may carry it inside a page: no `</script>` in it can end the script early. */
const scriptJson = (value: Json | readonly ReadAnswer[]) =>
  JSON.stringify(value).replaceAll("<", String.raw`\u003c`);

/**
 * The page: the frame's stylesheet and runtime, and a stand-in for the shell, which loads the screen and keeps its
 * reads for the host to answer. The runtime and the stand-in share one window, so the frame's messages to its parent
 * come back to this window, where both hear them; each reads only its own kind.
 */
const page = (code: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="runtime.css" />
    <script>
      (() => {
        const code = ${scriptJson(code)};
        const state = { reads: [], failed: [] };
        const post = (message) => window.postMessage(message, "*");
        window.addEventListener("message", (event) => {
          const message = event.data;
          if (!message || typeof message !== "object") return;
          if (message.type === "ready") post({ type: "load", code, scheme: "light", assets: "." });
          else if (message.type === "read") state.reads.push({ id: message.id, name: message.name, args: message.args });
          else if (message.type === "write") post({ type: "reply", id: message.id, reply: { ok: false, error: "This is a picture of the preview." } });
          else if (message.type === "failed") state.failed.push(String(message.why));
        });
        window.__impLook = {
          take() {
            const reads = state.reads;
            state.reads = [];
            return JSON.stringify({ reads, failed: state.failed });
          },
          answer(answers) {
            for (const each of answers) {
              post("why" in each ? { type: "unanswered", id: each.id, why: each.why } : { type: "answer", id: each.id, value: each.value });
            }
          },
          scheme(scheme) {
            post({ type: "scheme", scheme });
          },
        };
      })();
    </script>
    <script defer src="runtime.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`;

/** Waits `ms` in the page, then evaluates `expression` there. */
const after = (ms: number, expression: string) =>
  `new Promise((done) => setTimeout(done, ${String(ms)})).then(() => ${expression})`;

/** What a failure says, whatever was thrown. */
const why = (error: Error | string | undefined) =>
  error instanceof Error ? error.message : String(error);

/** Throws the error of a file operation that failed. */
function check(
  result: { readonly ok: true } | { readonly ok: false; readonly error: Error }
) {
  if (!result.ok) {
    throw result.error;
  }
}

/** One computer's browser and files, for one set of pictures. */
type Session = {
  readonly computer: PictureFiles;
  readonly context: Context;
};

/** Runs a command on the computer; answers what it printed, and its exit code. */
async function run({ computer, context }: Session, command: readonly string[]) {
  let out = "";

  const result = await computer.exec(
    command,
    {
      timeout: 30,
      onOutput: (chunk, _context, info) => {
        if (info.stream === "stdout") {
          out += chunk;
        }
      },
    },
    context
  );

  if (!result.ok) {
    throw result.error;
  }

  return { out: out.trim(), code: result.value.exitCode };
}

/** Runs agent-browser in the pictures' session; answers what an `eval` evaluated to, or throws why it failed. */
async function browse(session: Session, args: readonly string[]) {
  const { out, code } = await run(session, [
    "env",
    ...AGENT_ONLY.flatMap((name) => ["-u", name]),
    "agent-browser",
    "--session",
    SESSION,
    "--json",
    ...args,
  ]);

  if (code === 127) {
    throw new Error("the computer has no agent-browser");
  }

  let parsed: ReturnType<typeof printed.validate> | undefined;

  try {
    parsed = printed.validate(JSON.parse(out));
  } catch {
    parsed = undefined;
  }

  if (!parsed?.ok) {
    throw new Error(`agent-browser ${args[0] ?? ""} failed: ${out}`);
  }

  return parsed.value.data?.result;
}

/**
 * Starts the pictures' browser at the desktop's size. The session the last pictures closed may still be going away,
 * when agent-browser can't reach it for a moment: then it asks again, for a few seconds.
 */
async function started(session: Session) {
  const viewport = ["set", "viewport", "1280", "800", "1"];

  for (let attempt = 1; ; attempt += 1) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- a retry: each attempt waits on the one before.
      return await browse(session, viewport);
    } catch (error) {
      if (attempt >= 5 || !String(error).includes("Failed to connect")) {
        throw error;
      }
    }

    // oxlint-disable-next-line no-await-in-loop -- as above: a pause before the next attempt.
    await new Promise((resolve) => {
      setTimeout(resolve, 1000);
    });
  }
}

/** The frame's script and stylesheet, as frame.html names them. */
async function frameBuild(clientFile: PicturesOptions["clientFile"]) {
  const html = await clientFile("/frame.html");
  const text = html ? new TextDecoder().decode(html) : "";
  const script = /src="(\/build\/[^"]+\.js)"/.exec(text)?.[1];
  const style = /href="(\/build\/[^"]+\.css)"/.exec(text)?.[1];

  if (!script || !style) {
    throw new Error("this host has no build of the app frame");
  }

  return { script, style, name: script.slice("/build/".length, -".js".length) };
}

/**
 * Writes the frame's files to the computer, in a folder of the build's in the computer's cache, once a build: the
 * runtime, its stylesheet and the fonts and art they name. Answers the folder.
 */
async function writeFrame(
  session: Session,
  clientFile: PicturesOptions["clientFile"]
) {
  const { computer, context } = session;
  const { script, style, name } = await frameBuild(clientFile);
  const home = (await run(session, ["sh", "-c", 'printf %s "$HOME"'])).out;
  const folder = `${home}/.cache/imp/look/${name}`;

  if ((await run(session, ["test", "-f", `${folder}/runtime.js`])).code === 0) {
    return folder;
  }

  const decode = (bytes: Uint8Array | undefined) =>
    new TextDecoder().decode(bytes);

  const [program, sheet] = await Promise.all([
    clientFile(script).then(decode),
    clientFile(style).then(decode),
  ]);

  const assets = new Set(
    [
      ...`${sheet}\n${program}`.matchAll(/\/assets\/(?:fonts|art)\/[\w.-]+/g),
    ].map(([file]) => file)
  );

  await Promise.all(
    ["fonts", "art"].map(async (dir) => {
      check(
        await computer.createDir(
          `${folder}/assets/${dir}`,
          { recursive: true },
          context
        )
      );
    })
  );

  await Promise.all(
    [...assets].map(async (file) => {
      const content = await clientFile(file);

      if (content) {
        check(await computer.writeFile(`${folder}${file}`, content, context));
      }
    })
  );
  check(
    await computer.writeFile(
      `${folder}/runtime.css`,
      sheet.replaceAll("url(/assets/", "url(assets/"),
      context
    )
  );
  // Last: the runtime's being there says the folder is whole.
  check(await computer.writeFile(`${folder}/runtime.js`, program, context));

  return folder;
}

/**
 * Answers the screen's reads until it asks for no more, as a read may lead to another (a detail's, once a list's
 * answered); answers why the screen failed, or "".
 */
async function answerReads(
  session: Session,
  read: (name: string, args: readonly Json[]) => Promise<Json>
) {
  for (let round = 0; round < 5; round += 1) {
    const take = after(round === 0 ? 400 : 250, "window.__impLook.take()");
    // oxlint-disable-next-line no-await-in-loop -- each round polls for what the screen asked after the last answers.
    const result = await browse(session, ["eval", take]);
    const state = taken.validate(JSON.parse(isText(result) ? result : "{}"));

    if (!state.ok) {
      throw new Error("the preview's page did not start");
    }

    const { reads, failed } = state.value;

    if (failed.length > 0) {
      return failed.join("; ");
    }

    if (reads.length === 0 && round > 0) {
      return "";
    }

    // oxlint-disable-next-line no-await-in-loop -- as above: this round's answers, before the next poll.
    const answers: ReadAnswer[] = await Promise.all(
      reads.map(async ({ id, name, args }) => {
        try {
          return { id, value: await read(name, args) };
        } catch (error) {
          return {
            id,
            why: why(error instanceof Error ? error : String(error)),
          };
        }
      })
    );

    // oxlint-disable-next-line no-await-in-loop -- as above.
    await browse(session, [
      "eval",
      `window.__impLook.answer(${scriptJson(answers)})`,
    ]);
  }

  return "";
}

/** One picture of the open page, at a size and in a scheme. */
async function shootAt(session: Session, stem: string, shot: Shot) {
  const file = `${stem}-${shot.file}`;
  const { width, height, scale, scheme } = shot;

  await browse(session, [
    "set",
    "viewport",
    String(width),
    String(height),
    String(scale),
  ]);
  await browse(session, [
    "eval",
    after(300, `window.__impLook.scheme("${scheme}")`),
  ]);
  await browse(session, ["eval", after(300, "true")]);
  await browse(session, ["screenshot", file]);

  const png = await session.computer.readBinaryFile(file, session.context);

  if (!png.ok) {
    throw png.error;
  }

  return {
    caption: shot.caption,
    data: Buffer.from(png.value).toString("base64"),
    mimeType: "image/png" as const,
  };
}

/** Opens the screen's page in the pictures' browser and shoots it at each size. */
async function shoot(
  options: PicturesOptions,
  id: string,
  code: string
): Promise<Pictures> {
  const session = { computer: options.files(), context: options.context };
  const folder = await writeFrame(session, options.clientFile);
  const name = `${folder}/${id}.html`;

  check(await session.computer.writeFile(name, page(code), options.context));

  try {
    await started(session);
    await browse(session, ["open", `file://${name}`]);

    const failed = await answerReads(
      session,
      async (operation, args) => await options.read(id, operation, args)
    );

    if (failed) {
      return { ok: false, why: `the screen failed in the browser: ${failed}` };
    }

    const desktop = await shootAt(session, `${folder}/${id}`, DESKTOP);
    const phone = await shootAt(session, `${folder}/${id}`, PHONE);

    return { ok: true, pictures: [desktop, phone] };
  } finally {
    await browse(session, ["close"]).catch(() => {
      // The browser is gone already.
    });
  }
}

/** Pictures, or why the attempt failed. */
async function attempt(options: PicturesOptions, id: string, code: string) {
  try {
    return await shoot(options, id, code);
  } catch (error) {
    return {
      ok: false as const,
      why: why(error instanceof Error ? error : String(error)),
    };
  }
}

/** Takes pictures of an app's screen, from its built script; answers them, or why there are none. */
export function appPictures(options: PicturesOptions) {
  return async function pictures(id: string, code: string): Promise<Pictures> {
    const limit = Promise.withResolvers<Pictures>();

    const timer = setTimeout(() => {
      limit.resolve({ ok: false, why: "the browser took too long" });
    }, LIMIT_MS);

    try {
      return await Promise.race([attempt(options, id, code), limit.promise]);
    } finally {
      clearTimeout(timer);
    }
  };
}
