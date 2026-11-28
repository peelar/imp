# Imp's cloud

> [!NOTE]
> **An experiment, and not ready to use.** Signing in works, and each person gets an Imp of their own, but it doesn't run the imp yet. Self-hosted Imp ([Install the host](install.md)) has everything today.

Imp's cloud is Imp as a web service: you sign in with Google and see only your own Imp, with nothing to install. It runs on Cloudflare, and `cloud/` provisions it with [Alchemy](https://alchemy.run). A self-hosted host, and the Mac app connected to one, keep working without signing in.

## How it fits together

| Part | Where | What it does |
| --- | --- | --- |
| The Worker (`cloud/src/worker.ts`) | Cloudflare | Serves sign-in under `/api/auth`, shows the sign-in page to anyone not signed in, and sends every other request to the signed-in person's Imp. |
| Sign-in (`cloud/src/auth.ts`) | Cloudflare, accounts in D1 | [Better Auth](https://better-auth.com) with Google as the only way in. Accounts are invite-only: a Google account whose email is not in `INVITED_EMAILS` can't create one. The Mac app sends its session as `Authorization: Bearer <token>`, since it can't keep a browser cookie. |
| A person's Imp (`cloud/src/imp.ts`) | Cloudflare, one Durable Object per account | Holds that person's data in its own SQLite. It remembers whose it is, and refuses any other account. |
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

3. Run `pnpm --filter @imp/cloud deploy`. Alchemy asks you to sign in to Cloudflare the first time and keeps the profile in `~/.alchemy`. It creates the D1 database, applies `cloud/migrations`, and uploads the Worker. The session-signing secret is minted on the first deploy and kept in Alchemy's state, so later deploys don't sign anyone out.

## What is left

The host's parts move into a person's Imp object one at a time, starting with what keeps data. `host/src/sql/sql.ts` is the first step: every part that keeps SQLite now uses one interface that a Durable Object's storage can fill. Still to come: the conversation on Pi Durable's Durable Object storage, memory, secrets encrypted in the object, apps as Dynamic Workers, shell builds, the provided computer, and the Mac app signing in to the cloud.
