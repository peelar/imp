# Imp's cloud

> [!NOTE]
> **An experiment.** You can sign in, connect a model with your own API key, chat with your imp, and it remembers what you tell it. It has no apps, computer, secrets or routines yet, and the Mac app can't sign in to it yet. Self-hosted Imp ([Install the host](install.md)) has everything today.

Imp's cloud is Imp as a web service: you sign in with Google and see only your own Imp, with nothing to install. It runs on Cloudflare, and `cloud/` provisions it with [Alchemy](https://alchemy.run). A self-hosted host, and the Mac app connected to one, keep working without signing in.

## How it fits together

| Part | Where | What it does |
| --- | --- | --- |
| The Worker (`cloud/src/worker.ts`) | Cloudflare | Serves sign-in under `/api/auth`, shows the sign-in page to anyone not signed in, serves the shell's web build (`client/dist`) to whoever is, and sends every other `/api` request to the signed-in person's Imp. |
| Sign-in (`cloud/src/auth.ts`) | Cloudflare, accounts in D1 | [Better Auth](https://better-auth.com) with Google as the only way in. Accounts are invite-only: a Google account whose email is not in `INVITED_EMAILS` can't create one. The Mac app sends its session as `Authorization: Bearer <token>`, since it can't keep a browser cookie. |
| A person's Imp (`cloud/src/imp.ts`, `parts.ts`) | Cloudflare, one Durable Object per account | Holds that person's data in its own SQLite: their API key, their conversations (Pi Durable's harness on the object's storage) and the list of them, and what the imp remembers (the same knowledge graph and tools as a host's memory, kept under one key of the object's storage). It serves the shell's API as a host does (`/api/live/*`, `/api/call/*`, `/api/image/*`), using the host's own account, chats and live parts. A turn that outlives its request goes on: the object keeps an alarm armed while the imp works, so an evicted object wakes and resumes it. It remembers whose it is, and refuses any other account. |
| The model | The person's own API key | Any API that speaks OpenAI's Chat Completions, entered in the onboarding. The cloud has no ChatGPT sign-in. |
| The agent's computer | E2B, provided by Imp | Not connected yet. |

The decisions behind this shape, and what each edition gets, are in the [cloud decisions](https://ampcode.com/artifacts/imp-cloud-decisions-dd24f2a2-e4fb-420f-abb0-55437ac50103).

## Deploy it

1. Create a Google OAuth **Web application** client in the Google Cloud console, with `<your address>/api/auth/callback/google` as its redirect URI.
2. Write `cloud/.env` (keep it out of git):

   ```dotenv
   GOOGLE_CLIENT_ID=…
   GOOGLE_CLIENT_SECRET=…
   IMP_CLOUD_URL=https://imp.example.com
   INVITED_EMAILS=you@example.com,a-friend@example.com
   ```

3. Run `pnpm --filter @imp/cloud deploy`. It builds the shell for the web first (`client/dist`, with Exact from `sh scripts/setup.sh`), then Alchemy asks you to sign in to Cloudflare the first time and keeps the profile in `~/.alchemy`. It creates the D1 database, applies `cloud/migrations`, and uploads the Worker. The session-signing secret is minted on the first deploy and kept in Alchemy's state, so later deploys don't sign anyone out.

## What is left

The host's parts move into a person's Imp object one at a time. The model account, the conversations and memory run there now, on the same code a self-hosted host runs. The shell knows it is talking to the cloud (the account's `edition`), so it doesn't ask for a computer, offers no app building, Tricks or Computer tab, and shows only the Settings sections the cloud has (General and Memory). Still to come: secrets encrypted in the object, apps as Dynamic Workers, shell builds, routines, the provided computer, and the Mac app signing in to the cloud.
