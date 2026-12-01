// An app's folder on its way between the agent's workspace, on the agent's machine, and the host. The agent works on
// `apps/<id>/` there; the host reads the three files when the agent asks for a preview, and writes an app's current
// code there, with what the agent needs to read beside it, when the agent asks for it. Nothing else crosses over.
import type { Context } from "@earendil-works/chord/context";
import type { RemoteExecutionEnv } from "@earendil-works/pi-env";
import {
  APP_CSS,
  APP_FILES,
  APP_ID,
  appFileEntries,
  type AppFiles,
  withCss,
} from "../apps/apps.ts";
import type { StudioGuide } from "./kept.ts";

export type AgentWorkspaceOptions = {
  readonly guide: StudioGuide;
  /** The agent's files, and where it works on them: the current computer's, which the owner may switch. */
  readonly files: () => AgentFiles;
  readonly workspace: () => string;
  readonly context: Context;
};

export type AgentWorkspace = ReturnType<typeof agentWorkspace>;

/** What the studio does with the agent's files. */
export type AgentFiles = Pick<
  RemoteExecutionEnv,
  "readTextFile" | "writeFile" | "createDir"
>;

type AppFile = (typeof APP_FILES)[number] | typeof APP_CSS;

/** A file to write into the workspace, by its path there. */
type WorkspaceFile = { readonly file: string; readonly content: string };

/** Throws what an app's id must be, unless `id` is one. */
export function requireAppId(id: string) {
  if (!APP_ID.test(id)) {
    throw new Error(
      `An app's id is lowercase letters and digits, such as "calendar"; "${id}" is not.`
    );
  }
}

/** A new app's files: a list of notes named for the app, to change into what the user asked for. */
export const starter = (guide: StudioGuide, id: string): AppFiles => {
  const name = id.charAt(0).toUpperCase() + id.slice(1);
  const files = guide.starter;

  return {
    ...files,
    "app.json": files["app.json"]
      .replaceAll("{{id}}", id)
      .replaceAll("{{name}}", name),
  };
};

export function agentWorkspace(options: AgentWorkspaceOptions) {
  const { context, guide } = options;

  /**
   * What the agent reads beside its apps, as files under `base`: the guide, the SDK its server.ts is written against,
   * and the app kit its app.tsx is (`@imp/app`, whose every export kit.ts describes).
   */
  const reading = (base: string): WorkspaceFile[] => [
    ...guide.recipes.flatMap(({ id, files }) =>
      appFileEntries(files).map(([name, content]) => ({
        file: `${base}/recipes/${id}/${name}`,
        content,
      }))
    ),
    { file: `${base}/GUIDE.md`, content: guide.guide },
    { file: `${base}/sdk.ts`, content: guide.sdk },
    {
      file: `${base}/kit.ts`,
      // Beside the apps, the SDK is sdk.ts, not app.ts.
      content: guide.kit.replaceAll('"./app.ts"', '"./sdk.ts"'),
    },
  ];

  const makeDir = async (dir: string) => {
    const made = await options
      .files()
      .createDir(dir, { recursive: true }, context);

    if (!made.ok) {
      throw new Error(`Could not make ${dir}: ${made.error.message}`);
    }
  };

  /** Writes one file; answers what went wrong, if anything did. */
  const write = async ({ file, content }: WorkspaceFile) => {
    const written = await options.files().writeFile(file, content, context);

    return written.ok
      ? []
      : [`Could not write ${file}: ${written.error.message}`];
  };

  return {
    /** Reads `apps/<id>/` from the agent's workspace. */
    async read(id: string): Promise<AppFiles> {
      const folder = `${options.workspace()}/apps/${id}`;

      const read = async (name: AppFile) => ({
        name,
        text: await options.files().readTextFile(`${folder}/${name}`, context),
      });

      const content = ({ name, text }: Awaited<ReturnType<typeof read>>) => {
        if (!text.ok) {
          throw new Error(
            `Could not read apps/${id}/${name} in your workspace: ${text.error.message}`
          );
        }

        return text.value;
      };

      // The files are read together; when several are missing, the error names the first. app.css may be missing.
      const [json, screen, server, css] = await Promise.all([
        read("app.json"),
        read("app.tsx"),
        read("server.ts"),
        read(APP_CSS),
      ]);

      return withCss(
        {
          "app.json": content(json),
          "app.tsx": content(screen),
          "server.ts": content(server),
        },
        css.text.ok ? css.text.value : undefined
      );
    },
    /**
     * Writes an app's files as `apps/<id>/` in the agent's workspace, with what the agent reads beside them. Answers
     * the workspace's apps folder.
     */
    async write(id: string, files: AppFiles) {
      const base = `${options.workspace()}/apps`;
      const beside = reading(base);

      // The app's folder, which makes the apps folder too, and the recipes' folders.
      await Promise.all(
        [id, ...guide.recipes.map((recipe) => `recipes/${recipe.id}`)].map(
          async (dir) => {
            await makeDir(`${base}/${dir}`);
          }
        )
      );

      const failures = await Promise.all(
        [
          ...APP_FILES.map((name) => ({
            file: `${base}/${id}/${name}`,
            content: files[name],
          })),
          // Always written, empty when the app has none, so an old one never comes back with the next preview.
          { file: `${base}/${id}/${APP_CSS}`, content: files[APP_CSS] ?? "" },
          ...beside,
        ].map(write)
      );

      // The files are written together; when several fail, the error names the first.
      const [failure] = failures.flat();

      if (failure !== undefined) {
        throw new Error(failure);
      }

      return base;
    },
  };
}
