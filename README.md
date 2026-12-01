<img src="client/public/assets/icons/app/icon-512.png" alt="The imp: a woodcut face with horns" width="112">

# Imp

Your own imp: an assistant that runs errands in your apps and builds new ones for you.

Chat is home. Ask for something, and the imp does it on a Linux computer of its own. Ask for a tool, and it builds
an app that stays: a screen you keep using, which the imp can also operate for you.

<a href="docs/media/imp-launch.mp4"><img src="docs/media/imp-launch.gif" alt="Imp's launch video: on the web the imp builds a Habits app and it is saved; on an iPhone the imp ticks a habit off when told; the Mac app shows it live; a tick on the Mac reaches the web and the phone at once." width="100%"></a>

> [!WARNING]
> Imp is an early prototype. Expect everything to change.

## Features

- **A computer of its own.** The imp works on a Linux computer with a desktop and Chrome, which keeps its files. You
  can watch it work there, or take over.
- **Apps it builds for you.** New apps open as a preview on a copy of their data, with Save, Discard and Undo. Every
  version of their code is kept, and can be backed up to a private GitHub repository.
- **Memory.** It remembers what it learns about you and about itself, and Settings lets you forget any of it.
- **Threads.** Ask for something on a schedule, or for the same work on many rows of an app, and each runs in a thread of its own in the sidebar.
- **Secrets it never holds.** API keys and website logins live in a vault, and are added to the imp's requests on
  their way out, so neither the imp nor its computer ever sees them.
- **Your ChatGPT plan is the model.** Sign in with ChatGPT, and the imp runs on your plan.

## Get Imp

Imp is the Mac app with Imp's cloud: sign in with Google, then with ChatGPT, and ask. Imp's cloud is invite-only while
it is an experiment, and it does not yet have everything below; [Imp's cloud](docs/cloud.md) says what it has.

Self-hosting is how Imp is developed and tested: [Install the host](docs/install.md) runs the whole of Imp on a
machine of yours.

## Development

With Node 24+ and git:

```sh
sh scripts/setup.sh  # pnpm and the dependencies, then a build of the web app
pnpm start           # http://localhost:8787
pnpm check           # lint, the design system, unused code, formatting and types
pnpm test            # the host's and the cloud's tests
pnpm walkthrough     # the web app end to end in a browser, every screen photographed
```

[Development](docs/development.md) explains setup, the repository's layout and the other checks.
[`AGENTS.md`](AGENTS.md) holds the conventions code in this repository follows, and
[`.changeset/README.md`](.changeset/README.md) explains how a change is released.

## Documentation

The [docs](docs/README.md) cover how Imp works inside, and hosting your own for development:

- **Imp's cloud:** [what it is and how it runs](docs/cloud.md)
- **Self-hosting:** [install](docs/install.md), [the imp's computer](docs/computer.md),
  [configuration](docs/configuration.md), [updates](docs/updates.md)
- **How it works:** [architecture](docs/architecture.md), [apps](docs/apps.md), [machines](docs/machines.md),
  [memory](docs/memory.md), [routines](docs/routines.md), [the secrets vault](docs/vault.md),
  [security](docs/security.md)
- **[Building apps](docs/building-apps.md)** by hand

## License

[MIT](LICENSE).

## Credits

Fonts: Instrument Serif, Instrument Sans, Pinyon Script and IBM Plex Mono, under the SIL Open Font License
(`client/public/assets/fonts`).
