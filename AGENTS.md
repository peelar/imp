# Imp

## Who Imp is for

Imp is for people who do knowledge work and are not engineers. Decide every screen, word and setup step for them.

- The person never needs a terminal, a config file, an API key they must make themselves, or another coding agent.
- The app's words are theirs: "your Mac", "your files", "the imp's computer". Never VM, container, sandbox, SSH, token or tailnet outside Settings' advanced parts and `docs/`.
- The person asks for an outcome. The imp chooses where to work, and the chat says where.
- Imp's cloud with the Mac app is the product. Self-hosting is how Imp is developed and tested, not something Imp is positioned or designed around: keep it working, and never shape a screen or a flow for it.

## Conventions

Rules and conventions you can't read from the code. For how things work, read the code.

- A secret's value lives only in the vault. The only code that reads it back is mitmproxy's addon (`host/src/secrets/inject.py`) and `signIn` in `host/src/secrets/logins.ts`. Never log it, show it, or send it to the agent's machine. The machine gets stand-ins for API keys, and a login is typed straight into its own site's page.
- An app's data never leaves the host, except what a shared app's tools answer other assistants over MCP (`assistants/`). Only `apps/data.ts` opens an app's SQLite file.
- `host/src` has one folder per bounded context, and the folders are the architecture (`docs/architecture.md` draws the map). From outside a context, import only its entry, `<context>/<context>.ts`, and export from there what others need. A context may use only the contexts `scripts/boundaries.ts` lists for it, and `pnpm check` refuses the rest. Put new code in the context that owns the behavior. When it needs another context, or a new context, change the map in `scripts/boundaries.ts` and `docs/architecture.md` in the same commit, and say why in its message. Never work around the check with a re-export that hides who depends on whom.
- If you change `scripts/boundaries.ts`, add a crossing to `scripts/lint-policy.ts` that shows the check refuses it.
- Where code goes, in this order. Code that runs on the agent's machine goes in `host/machine/`. Code that owns data, a setting, a package or a product rule goes in the context that owns that behavior, or in a new context. Something only the files at the top of `host/src` read is still a context, one no other context uses, as `flags/` is. Code several contexts need belongs to the context whose concept it is, or is a context of its own named for what it does, such as `live/` or `processes/`. There is no shared folder every context may use. The files at the top of `host/src` only open the contexts and connect them.
- Name a context the person can see by the name the app shows for it, in the sidebar, in Settings or in `docs/`: `tricks/`, `routines/`, `secrets/`. Name one they never see by what it does. A file or function that maps directly to something in the app uses the app's word too.
- Code in `host/machine/` runs on the agent's machine with its types stripped. It may use the `ws` package and nothing else, and import only types from `host/src`, from a context's entry. `pnpm check` refuses the rest.
- Only `host/src/server.ts` reads settings from the environment. Every other part is handed what it needs through `HostOptions`, and `pnpm check` refuses a `process.env.<NAME>` anywhere else.
- Each machine provider is an adapter in `machine/`, and only `computer/machines.ts` picks one, from the owner's choice. Everything else goes through the `Machine` interface in `machine/machine.ts`.
- The shell keeps at most five live streams open. Browsers allow six connections per server, and a sixth makes every other request hang. Put new shell state on a stream that already exists, as `account` carries the computer, memory, secrets and backup. An app's stream is open only while its tab is. Gate every stream on `not page.frozen` too, so a frozen page (a background tab, or one in the back/forward cache) lets go of its connections.
- Every program the host starts registers with `killOnExit` (`processes/processes.ts`), so it stops when the host stops.
- Read JSON files in the data directory with `readKept` (`datadir/datadir.ts`). A damaged file must never stop the host.
- Check anything that comes from outside the process (files, HTTP, `JSON.parse`, child processes, the model's tool arguments, the agent's machine) against a `pi-schema` schema before using it.
- When you add a new top-level name to the shell's API, add it to `RESERVED` in `apps/folders.ts` too, so no app can take it as its id.
- The shell's screens are built from its design system (`docs/design.md`): app.forma's tokens, look.contract's text styles and controls.contract's controls. `pnpm check` refuses a font, colour or pixel spacing of their own. A look the system lacks goes into those files first.
- Don't edit the `// <apps:…>` blocks in `client/app.contract` and `client/app.ts` by hand. They are generated: run `node host/scripts/shell.ts`.
- Code in `host/src` and `host/machine` may only import packages listed under `dependencies` in `host/package.json`. In a checkout the root's packages resolve too, from the root's `node_modules`, but a release ships only the host's own dependencies.
- Node runs the host's TypeScript as it is, so use only syntax that can simply be erased: no enums, namespaces or constructor parameter properties.
- The lint rules are strict on purpose. Fix the code, not the config, and don't add `oxlint-disable` comments. There are two exceptions: a type assertion that truly can't be avoided (with a `// SAFETY:` comment above it saying why it holds), and a retry or polling loop that must wait one step at a time. Write the reason after `--`.
- If you change `oxlint.config.ts`, add a probe to `scripts/lint-policy.ts` that shows the rule fires.
- When a file or function grows past a lint limit, split it by what each part is responsible for, and say so in the new file's opening comment.
- Imp's cloud in production is the Alchemy stage `prod` in `cloud/`, which `.github/workflows/cloud.yml` deploys on every push to `main`. To look at production, fix it or set it up, follow `docs/cloud.md` under Production. A failed Cloud run's first error says what is missing. Fix production by pushing code, not by deploying from a checkout, and never deploy without `--stage prod`.
- `client/exact-rev` is the only place that pins Exact's version. Setup, CI and releases all read it.
- A new feature lands for everyone, unless the user says it goes behind a feature flag; say in the chat which it does, without asking. A flag is declared in `host/src/flags/flags.ts`, off by default, and `host.ts` hands the parts what it changes; no part decides a flag itself.
- Every change to what Imp does needs a changeset in the same commit: `.changeset/<name>.md`, marked `patch` or `minor`, with a sentence or two written for the person using Imp. Pushing to `main` releases it to every installed host. A refactor says `Changeset: none` in its commit message instead. Changes to tests, CI and docs need neither.
- When the host's behavior, settings or files change, update the page in `docs/` that describes it.
- New behavior in the host's HTTP API gets a test in `host/test/`.
- Before calling a change done, run `pnpm check` and `pnpm test`. If you touched the client or what the host sends it, also run `bun exact.mjs test web` in `client/`.
- Passing tests don't show that a person can use the app. Before you hand over any change a person can see or reach (a screen, a flow, onboarding, an app's bar, what the host sends the client), run `pnpm walkthrough` and look at every screenshot it lists, at every size, with view_media or the like. It drives the real host in a browser through onboarding, connecting GitHub, the imp building an app and saving it, managing apps and every place in the sidebar and Settings. Compare each screen with what the change and the person's request mean it to show: content cut off or under a bar, a missing control, a step that never finishes, landing on the wrong page. In the reply, embed the shots of the screens the change touched. A screen or flow you add gets its steps in `client/walkthrough/walkthrough.test.contract`, or in `scripts/walkthrough.sh` when it needs the host's own page, in the same commit.
- The Mac app draws natively, with a toolbar and safe areas no browser shows. A change to layout, the bars or the window must also pass `pnpm walkthrough mac` on macOS (in an orb, start a Mac satellite and run `sh scripts/setup.sh mac` there first). If you can't run it, say so in the reply.
- A walkthrough uses the scripted model and fake sign-ins. When a change touches the real ChatGPT or GitHub sign-in, or what a real model does, say in the reply that those were not exercised.
