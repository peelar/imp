# Imp's cloud

> [!NOTE]
> **An experiment.** You can sign in, connect a model with your ChatGPT plan or your own API key, chat with your imp, it remembers what you tell it, it works on a computer of its own, and your Todos list is there for you and the imp. It has no other apps, app building, secrets or routines yet. Self-hosted Imp ([Install the host](install.md)) has everything today.

Imp's cloud is Imp as a web service: you sign in with Google and see only your own Imp, with nothing to install. It runs on Cloudflare, and `cloud/` provisions it with [Alchemy](https://alchemy.run). The Mac app signs in to it too. A self-hosted host, and the Mac app connected to one, keep working without signing in.

## How it fits together

| Part | Where | What it does |
| --- | --- | --- |
| The Worker (`cloud/src/worker.ts`) | Cloudflare | Serves sign-in under `/api/auth`, shows anyone not signed in a landing page (`cloud/src/landing.ts`) that signs in with Google and gives the command that installs the Mac app, with the build's fonts, art and icons it needs, serves that installer at `/install-mac.sh` (the repository's `scripts/install-mac.sh`, pointed at this cloud), serves the page that signs the Mac app in at `/mac`, serves the shell's web build (`client/dist`) to whoever is, and sends every other `/api` request to the signed-in person's Imp. |
| Sign-in (`cloud/src/auth.ts`) | Cloudflare, accounts in D1 | [Better Auth](https://better-auth.com) with Google as the only way in. Accounts are invite-only: a Google account whose email is not in `INVITED_EMAILS` can't create one. D1 runs in one region, so a browser keeps its session in a signed cookie for five minutes and most requests don't ask D1; a session ended elsewhere still lets that browser in until its cookie runs out. The Mac app can't keep a browser cookie, so it signs in by a device code ([RFC 8628](https://datatracker.ietf.org/doc/html/rfc8628), Better Auth's device-authorization plugin): it shows a code, the person allows that code at `/mac` in their browser, signed in with Google, and the app's polling gets a session of its own. It keeps that session in the Keychain and sends it as `Authorization: Bearer <token>`. |
| A person's Imp (`cloud/src/imp.ts`, `parts.ts`) | Cloudflare, one Durable Object per account | Holds that person's data in its own SQLite: their ChatGPT sign-in or API key, their conversations (Pi Durable's harness on the object's storage) and the list of them, and what the imp remembers (the same knowledge graph and tools as a host's memory, kept under one key of the object's storage). It serves the shell's API as a host does (`/api/live/*`, `/api/call/*`, `/api/image/*`), using the host's own account, chats and live parts. A turn that outlives its request goes on: the object keeps an alarm armed while the imp works, so an evicted object wakes and resumes it. It remembers whose it is, and refuses any other account. |
| Their apps (`cloud/src/apps.ts`, `runner.ts`) | Cloudflare, Dynamic Workers in facets of the person's Imp | Each installed app's code runs as a [Dynamic Worker](https://developers.cloudflare.com/dynamic-workers/) in a facet of its person's Imp, with its data in the facet's own SQLite, apart from the Imp's and every other app's. The Imp checks what each app reports and answers with the host's own checks, so the shell and the imp's `find_actions` and `run_action` reach an app as on a self-hosted host. An app can't reach the network yet. The apps are the ones Imp ships, kept in the Worker's code (`cloud/src/shipped.json`; after changing `client/apps`, run `node cloud/scripts/shipped.ts`). Only Todos is offered, and a new Imp has it installed: GitHub reads with the person's key, which waits for secrets. |
| The model | The person's ChatGPT plan, or their own API key | OpenAI's Sign in with ChatGPT, as on a self-hosted host: the person allows Imp on OpenAI's page, pastes the address their browser lands on into the onboarding, and their Imp object keeps the tokens in its SQLite. Its requests go to `api.openai.com`, which takes them from a Worker; `chatgpt.com`'s Codex backend refuses any request carrying the `CF-Worker` header Cloudflare adds. Or any API that speaks OpenAI's Chat Completions, entered in the onboarding. |
| The imp's computer (`cloud/src/computer.ts`) | E2B, on the owner's account | One E2B sandbox per person, of 2 vCPUs and 4 GB, made from the template a deploy keeps (`cloud/scripts/computer.ts`), through the same adapter a self-hosted host uses (`host/src/machine/e2b.ts`). The person's Imp starts it when the imp first uses it, and E2B pauses it after ten minutes unused, keeping its files and memory. The imp's tools reach agentd on it through pi-env over a WebSocket, and the Computer tab shows its screen the same way. It runs at most a daily allowance, and has no secrets: the imp's commands reach the internet as they are. See [The imp's computer](#the-imps-computer). |

The decisions behind this shape, and what each edition gets, are in the [cloud decisions](https://ampcode.com/artifacts/imp-cloud-decisions-dd24f2a2-e4fb-420f-abb0-55437ac50103).

## The imp's computer

Every person's computer runs on the owner's E2B account, which `E2B_API_KEY` names, and E2B bills the owner for the time each runs: about $0.17 an hour at this size. Nobody else sees E2B, the key, or the word sandbox.

- **The daily allowance.** Each computer runs at most `COMPUTER_DAILY_MINUTES` a day, 120 when it is not set; days start at midnight UTC. The person's Imp counts each run from its start until E2B pauses it, and never lets E2B keep it running past what is left: at the end of the allowance E2B pauses it, and until the next day the imp's tools answer that the computer is resting, which the imp tells the person, and the Computer tab says "Resting until tomorrow". Set it as a repository variable (`gh variable set COMPUTER_DAILY_MINUTES --repo peelar/imp`), then rerun the Cloud workflow; `0` leaves the cloud without computers.
- **Switching one person's computer off.** Pause it in the [E2B dashboard](https://e2b.dev/dashboard) under Sandboxes: each carries its person's `email` in its metadata. Only their Imp wakes it again, so to keep it off add their email to the `COMPUTER_STOPPED_EMAILS` repository secret (comma-separated) and rerun the Cloud workflow. Until it is taken off the list, their imp's tools answer that the computer is switched off, and the Computer tab says so. A deploy keeps every computer's files.

## Production

Production is the Alchemy stage `prod` in Imp's Cloudflare account. Every push to `main` deploys it: the [Cloud workflow](../.github/workflows/cloud.yml) builds the shell, runs `pnpm --filter @imp/cloud run deploy`, then `sh cloud/scripts/smoke.sh` against the live address. Alchemy keeps the stack's state in a state-store Worker inside the same Cloudflare account, not on any one machine, so CI and anyone signed in to that account see and change the same stack. The account needs the [Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/): the apps run as [Dynamic Workers](https://developers.cloudflare.com/dynamic-workers/pricing/), which only it has. Each app's code is one Dynamic Worker, whoever's Imp loads it, so what they cost grows with the apps and their versions, not with the people. Always pass `--stage prod` (the package scripts do): without it Alchemy deploys a separate stack named `live_<your user>`.

### Repository secrets

The workflow reads these from the repository's Actions secrets. While any is missing its first step fails and names them.

| Secret | What it is | How to make it |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | The account the stack deploys into | Cloudflare dashboard → Account home → the account's ⋯ menu → Copy account ID. |
| `CLOUDFLARE_API_TOKEN` | How CI signs in to Cloudflare | Cloudflare dashboard → My Profile → API Tokens → Create Token → Custom token, named `imp-cloud-ci`, for the one account, with Workers Scripts Edit, D1 Edit, Secrets Store Edit, Account Settings Read, Workers Tail Read and Workers Observability Read, plus Zone Read, Workers Routes Edit and DNS Edit on the zone of a custom domain. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in | Google Cloud console → APIs & Services → Credentials → Create OAuth client ID → Web application, with `<IMP_CLOUD_URL>/api/auth/callback/google` as an authorized redirect URI. Its consent screen needs the `email` and `profile` scopes. While the consent screen is in Testing, only its test users can sign in, so add each invited email there too. |
| `IMP_CLOUD_URL` | The address people open, with no trailing slash | A host on a zone in the same Cloudflare account, such as `https://imp.peelar.dev`: the deploy makes it the Worker's custom domain, with its DNS record and certificate. Or the Worker's `workers.dev` address, which a deploy prints as the stack's `url`. |
| `INVITED_EMAILS` | Who may create an account, comma-separated | The Google accounts to let in. |
| `E2B_API_KEY` | The owner's E2B account, which every person's computer runs on and is billed to | [E2B dashboard](https://e2b.dev/dashboard) → API Keys. Each deploy makes sure the account has the computer's template (`cloud/scripts/computer.ts`); the first after `host/machine/setup.sh` changes builds it, which takes minutes. |
| `COMPUTER_STOPPED_EMAILS` | Optional: whose computers the owner switched off, comma-separated | See [The imp's computer](#the-imps-computer). |

Set each with `gh secret set <NAME> --repo peelar/imp` (it reads the value from stdin), then rerun the latest Cloud run from the Actions tab or with `gh workflow run cloud.yml --repo peelar/imp`.

With a custom domain the first deploy needs nothing more. Without one it can't know its `workers.dev` address yet: set `IMP_CLOUD_URL` to any `workers.dev` address, let the deploy run (the smoke check fails), read the `url` the deploy step printed, then set `IMP_CLOUD_URL` to it, add its callback to the Google client, and rerun.

### Looking at production

From `cloud/`, with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in `cloud/.env` (Alchemy reads it) or the environment. Each command evaluates the stack, so it also needs the app values there or fails with `SchemaError(Expected string at ["GOOGLE_CLIENT_ID"])`. GitHub won't show a secret again once set, so keep the real values somewhere you can read; for `logs` alone, placeholders do, since it changes nothing.

- `pnpm run plan` shows what a deploy of the checkout would change.
- `pnpm run logs --since 1h`, or `--tail`, reads the Worker's logs: each request, `console` output and exceptions, including those of every person's Imp object. Workers Logs are on (Alchemy's default for a Worker).
- `sh scripts/smoke.sh <IMP_CLOUD_URL>` checks that the address answers as it should to someone signed out.
- `gh run list --workflow cloud.yml --repo peelar/imp` and `gh run view <id> --log-failed` show what the last deploys did.

The Cloudflare dashboard shows the same under Workers & Pages (the Worker, its Durable Objects and logs) and Storage & Databases → D1 (accounts and sessions).

### Fixing it

Fix production in code and push to `main`; the workflow deploys it. Run `pnpm run deploy` from a laptop only when CI itself is broken: it deploys the checkout as it is, uncommitted changes included, and needs the values above in `cloud/.env` or the environment. A person's data lives in their Durable Object and accounts live in D1, and neither changes with a deploy. Deploying an older commit rolls back the code.

## What is left

The host's parts move into a person's Imp object one at a time. The model account, the conversations, memory and the shipped apps run there now, on the same code a self-hosted host runs. The shell knows it is talking to the cloud (the account's `edition`), so it doesn't ask for a computer, offers no app building or Tricks, and shows only the Settings sections the cloud has (General, Memory and Secrets). General names who is signed in to Imp (the account source's `signedInAs`) apart from the ChatGPT account, with Log out, which ends that session through Better Auth's sign-out (the Mac app's main process ends its own and forgets its token). On the web, the sidebar's foot offers the Mac app by the same install command as the landing page. The Mac app opens the computer's screen in a browser window, which the browser's own sign-in lets in, since the Mac app's session can't sign a frame in. Secrets run on the host's own secrets context (`cloud/src/secrets.ts`), with three parts the object provides in place of OpenBao, mitmproxy and files:

- **The vault** (`cloud/src/vault.ts`): envelope encryption. Each secret's fields are sealed with AES-GCM under the person's own data key, bound to the secret's name; the data key is kept wrapped by a key derived from `SECRETS_KEY`, a Worker secret Alchemy mints once. The object's storage alone opens nothing. Descriptions (kind, hosts, stand-in) sit beside the value in the clear, as OpenBao keeps its metadata. Losing `SECRETS_KEY` (destroying the stack's state) loses every saved secret.
- **The key route**: a request of an app's or a connection's gets its keys put on, and taken out of the answer, in the object itself (`host/src/secrets/inject.ts`, the same rules as `inject.py`). Each use shows in Recent use.
- **The records** (what the imp asked for, recent uses) in the object's key-value storage.

Imp's cloud has no Connect GitHub yet, so when the imp asks for GitHub the person pastes a token like any other key. Still to come: commands on the imp's computer getting the keys (they get stand-ins only: agentd would hand the object the plain request), apps' `app.fetch` in the cloud (the shipped GitHub app with it), Connect GitHub, building apps, and routines.
