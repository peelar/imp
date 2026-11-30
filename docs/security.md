# Security model

Imp gives an agent a computer and your accounts. The design keeps one line clear: **the host holds what is yours, and the computer holds nothing it could not lose.**

## Who reaches the host

- The host listens on `127.0.0.1` only. Nothing reaches it except through a proxy on the same machine.
- `tailscale serve` is that proxy, and the only way in. Tailscale decides who gets through, and passes the signed-in login to the host in the `Tailscale-User-Login` header.
- With `OWNER_LOGIN` set, every other login gets `403 This Imp belongs to someone else.` Without it, everyone on your tailnet gets in.
- Writes (`POST /api/call/*`) accept JSON only, so a cross-site form can't send one without the browser asking first.
- The computer's screen checks both the login and the page's origin, so another site you have open cannot connect to it.
- The MCP server at `/mcp` is behind the same gate, and it turns away a browser page from any other origin.

## What other assistants receive

Other assistants on your tailnet, such as Claude Code or Cursor, can use the apps you share with them in Settings → Assistants, over MCP ([Apps](apps.md#other-assistants)). **This is the one way app data leaves the host:** what a shared app's tool answers goes to that assistant and to its model provider, under their terms. Nothing is shared until you turn an app on. Operations marked `agent: false` and drafts are never offered, and writes through MCP land in your apps as the imp's do.

## What the agent's computer can do

Assume anything on the computer can be read by the agent, and by whatever manages to steer it. The agent has root there. So:

- **Provider credentials stay on the host.** The E2B key and Tailscale identity never reach the computer, and nothing on it can call the provider's API.
- **Your data stays on the host.** App databases are SQLite files on the host, and leave it only through the apps you share with other assistants. App code on the computer reaches them only through the host, one call at a time.
- **Your secrets stay on the host.** The computer gets stand-ins. See [The secrets vault](vault.md).
- **MCP servers are reached from the host.** Their tokens stay in the vault, the MCP client holds only stand-ins, and nothing on the computer can call a server as you. See [Connections and MCP servers](connections.md).
- **Memory stays on the host.** It is a guarantee of the memory contract.
- **agentd requires a token** on every connection. The token is derived from `DATA_DIR/host-secret`, which only the host has.
- **This machine's container sees none of the host's files**, and publishes only agentd's port, on the host's loopback. It shares the machine's kernel, though, so it is a weaker wall than the cloud computer's sandbox (a virtual machine) or a computer of its own: a kernel flaw could let the agent out. Docker access is also root on the machine for the host's user. Choose the cloud computer or your own computer when that matters.
- **Nothing on your own computer listens on the network.** The host reaches agentd through SSH tunnels it opened, over Tailscale SSH, as the `imp` user, and the tailnet policy allows only this host to sign in.

## What only you can do

- **Save an app.** The imp previews a new version on a copy of your data. Only you make it live, and you can undo a save for 48 hours.
- **Forget a memory.** Settings lists everything the imp remembers, with a way to forget each fact.
- **Add a secret.** The imp can ask for one, but only you type a value, and only into Settings.
- **Operations marked `agent: false`** in an app are the screen's alone.
- **Agree to a write to an MCP server.** What a server answers can carry instructions, so the imp reads it as data, and it runs a tool the server does not mark read-only only once you agreed to it in the chat.

## Files to protect

`DATA_DIR` holds your ChatGPT sign-in or API key, your E2B key, the vault and its seal key, the host secret, and all app data. Sensitive files there are created with mode 0600. Back the directory up as a whole, and keep the backup as private as the host.
