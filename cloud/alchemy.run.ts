// Imp's cloud: the shared resources every person's Imp runs on (docs/cloud.md). Nothing here is per person: a
// person's Imp is a Durable Object, which exists as soon as the Worker addresses it by the person's account.
//
//   pnpm --filter @imp/cloud run deploy   builds the shell (client/dist) and deploys the `prod` stage. CI does this on
//   every push to main (.github/workflows/cloud.yml, docs/cloud.md under Production). By hand it needs Exact
//   (sh scripts/setup.sh), a Cloudflare profile (alchemy signs in on first use) and, in cloud/.env or the environment:
//     GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   a Google OAuth web client whose redirect URI is <url>/api/auth/callback/google
//     IMP_CLOUD_URL                            the address people open, such as https://imp.example.com
//     INVITED_EMAILS                           who may create an account, comma-separated, while the cloud is invite-only
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import { COMPATIBILITY_DATE, COMPATIBILITY_FLAGS } from "./compatibility.ts";

/** Better Auth's users, sessions and Google accounts. */
export const AuthDb = Cloudflare.D1.Database("AuthDb", {
  migrations: "./migrations",
});

export const Worker = Cloudflare.Worker("Imp", {
  main: "./src/worker.ts",
  // The shell's web build, which scripts/setup.sh makes (API_BASE_URL empty, so it asks the page's own origin). The
  // Worker runs first, so only a person signed in gets it.
  assets: { directory: "../client/dist", runWorkerFirst: true },
  compatibility: { date: COMPATIBILITY_DATE, flags: COMPATIBILITY_FLAGS },
  env: {
    DB: AuthDb,
    // One per person, named by their account (src/imp.ts).
    IMP: Cloudflare.DurableObject("Imp"),
    // Runs each app's code as a Dynamic Worker, in a facet of its person's Imp (src/apps.ts).
    LOADER: Cloudflare.WorkerLoader(),
    GOOGLE_CLIENT_ID: Config.String("GOOGLE_CLIENT_ID"),
    GOOGLE_CLIENT_SECRET: Config.Redacted("GOOGLE_CLIENT_SECRET"),
    IMP_CLOUD_URL: Config.String("IMP_CLOUD_URL"),
    INVITED_EMAILS: Config.String("INVITED_EMAILS"),
    // Signs sessions. Minted once and kept in Alchemy's state, so a deploy never signs everyone out. makeRandom binds
    // the text itself; Random would bind the whole resource as a JSON object.
    BETTER_AUTH_SECRET: Alchemy.makeRandom("BetterAuthSecret"),
  },
});

export default Alchemy.Stack(
  "imp-cloud",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const worker = yield* Worker;

    return { url: worker.url };
  })
);
