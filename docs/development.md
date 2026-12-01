# Development

You need Node 24+ and git. From the root of the repository:

```sh
sh scripts/setup.sh  # a minute or two the first time
pnpm start           # http://localhost:8787
```

Setup installs pnpm when it is missing, runs `pnpm install` for every workspace and the lint and type tooling, and builds the web app into `client/dist`, which the host serves. `sh scripts/setup.sh mac` also builds the Mac app on macOS (Xcode's command line tools give it `swiftc`, for its Swift helper); open it on your host with `cd client && IMP_HOST=http://localhost:8787 pnpm exec electron desktop/out`. Run setup again after a pull.

Open the app, continue with ChatGPT and enter the code it shows (or use an API key), then pick a computer. `MACHINE=local pnpm start` instead fixes the agent's computer to a directory on this one, with no isolation.

While you work on the client, `pnpm --filter @imp/client dev` rebuilds the web app on every change; reload the page to see it.

## The repository

The repository is a [Turborepo](https://turborepo.com) monorepo on pnpm workspaces, `host/`, `client/` and `cloud/`. `pnpm build`, `pnpm dev` and `pnpm test` at the root run each package's script of that name through turbo.

| Path | What it holds |
| --- | --- |
| `host/` | The host: the agent, the app gateway, the studio, memory, the vault and the HTTP API. Node runs its TypeScript directly. |
| `host/src/<context>/` | One part of the host each, such as `apps/` or `secrets/`, which the others reach only through `<context>/<context>.ts`. [Architecture](architecture.md#the-hosts-contexts) lists them and what each may use. |
| `host/machine/` | What runs on the agent's computer: agentd and `setup.sh`, which decides what is installed there. |
| `client/` | The app you open: one React renderer for the web and the Mac app (`client/src/`), the Mac app around it (`client/desktop/`), and the walkthrough. [Architecture](architecture.md#the-client) lists its folders. |
| `client/apps/<id>/` | One app per folder: `app.json`, its screen (`app.tsx`) and its server code (`server.ts`). |
| `sdk/` | The typed surface an app is written against: its server code (`app.ts`) and its screen's kit (`kit.ts`). |
| `cloud/` | Imp's cloud ([Imp's cloud](cloud.md)). |
| `docs/` | These docs, in plain Markdown. |
| `scripts/` | Setup, packaging, the walkthrough, the host and Mac installers, the check of the host's context map (`boundaries.ts`), the design system's check (`design.ts`), Imp's lint rules for the Mac app (`electron-rules.ts`), and the lint policy's probes. |

`AGENTS.md` holds the conventions code in the repository follows, and `.agents/setup` sets up an [Amp](https://ampcode.com) orb with `scripts/setup.sh`.

## Checks

| Command | Where | What it checks |
| --- | --- | --- |
| `pnpm check` | root | Lint ([Ultracite](https://www.ultracite.ai)'s oxlint and Stylelint rules, landmines, and Imp's rules for the Mac app), the host's context map and the client's layers, the design system, the lint policy, unused files, exports and dependencies ([knip](https://knip.dev), `knip.config.ts`), formatting, and the types of every part. CI runs it. |
| `pnpm test` | root | The host's HTTP API tests, each against its own host with a scripted model, and the cloud's. CI runs it. |
| `pnpm walkthrough` | root | The web app end to end as a person meets it, in Chromium with [Playwright](https://playwright.dev) (`client/walkthrough/web.spec.ts`), every screen photographed into `client/walkthrough/shots/` at a wide window, the Mac app's smallest window and a phone: onboarding, connecting GitHub, managing apps, the app directory, every place and Settings, the keyboard, and the imp building an app you preview and save. A walk fails on any error the page reports. About a minute. CI runs it and keeps the shots. |
| `pnpm walkthrough mac` | root, on macOS | The Mac app in Electron (`client/walkthrough/mac.spec.ts`), each shot the whole window with its traffic lights: onboarding, ⌘'s hints, Your Mac, a meeting handed to the imp, and an app the imp changes and saves. CI runs it on macOS. |
| `node scripts/smoke-machine.ts` | `host/` | One machine adapter on its own. |

After you change an app in `client/apps/` by hand, run `node cloud/scripts/shipped.ts`, which writes the cloud's copy of it; `pnpm test` fails until you do.
