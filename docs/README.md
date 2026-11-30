# Imp documentation

Imp is an assistant. You talk to it in a chat, and it does what you ask on a Linux computer of its own. Ask it for a tool, and it builds an app that stays: a screen you keep using, which the imp can also operate for you.

Imp is the Mac app with Imp's cloud. Self-hosting is how Imp is developed and tested. These docs are for the people who build and run it: how to install a host, how its parts fit together, and why they are built the way they are. They follow the code in [peelar/imp](https://github.com/peelar/imp), and the source files are named on each page, so you can read on from there.

> [!WARNING]
> **Early prototype.** Imp is young. Expect file layouts, settings and contracts to change between releases.

## The parts

- **The host** (`host/`) is the server you run. It runs the agent, signs in to ChatGPT (your Plus or Pro plan is the model) or uses an OpenAI-compatible API key, keeps every app's data in SQLite, and serves the app. It listens on localhost only. Tailscale is the door in front of it.
- **The agent's computer** is a durable Linux machine: a cloud computer (an [E2B](https://e2b.dev) sandbox), a computer of yours on your tailnet, or a container on the host's machine. The agent's tools run there, along with each app's server code and a desktop with Chrome that you can watch.
- **The client** (`client/`) is the app you open: one React renderer that the host serves on the web, and that the Mac app (Electron, with a Swift helper for what only macOS does) carries in a window of its own.
- **Apps** (`client/apps/<id>/`) are what the imp builds: a screen in TSX, server code, and a SQLite database on the host.
- **The SDK** (`sdk/`) is the typed surface an app is written against: its server code, and the kit its screen is built from.

## Contents

[What Imp is exploring](exploration.md): the question this repository is trying to answer, and what is still open

**Self-hosting, for development and testing**

- [Install the host](install.md): one command on a Linux or macOS machine on your tailnet
- [The agent's computer](computer.md): a cloud computer on E2B, a Linux computer of yours, or a container
- [Configuration](configuration.md): the host's environment variables and its data directory
- [Updates and releases](updates.md): how the host and the Mac app stay current, and how a release is made

**Imp's cloud (an experiment)**

- [Imp's cloud](cloud.md): Imp as a web service on Cloudflare, where you sign in with Google and see only your own Imp

**How it works**

- [Architecture](architecture.md): the host, the machine, the client, and how a request travels between them
- [Machines](machines.md): the adapter contract every machine provider implements
- [The design system](design.md): the shell's tokens, text styles and controls, and the check that keeps screens to them
- [Apps](apps.md): how an app runs, where its data lives, and how a new version reaches your screen
- [Your Mac](mac.md): folders you share from the Mac app, which the imp works in
- [Routines](routines.md): what the imp does on a schedule
- [Notifications](notifications.md): what the imp tells you while you are away, and where
- [Memory](memory.md): what the imp remembers, and how to plug in another memory system
- [The secrets vault](vault.md): how the imp uses your API keys without ever seeing them
- [Connections and MCP servers](connections.md): the services the host signs in to, and how the imp uses your MCP servers
- [Security model](security.md): who can reach your Imp, and where every credential lives

**Building on Imp**

- [Build an app](building-apps.md): the app folder, its operations and its screen, by hand
- [Development](development.md): run Imp from a checkout, and the repository's checks
