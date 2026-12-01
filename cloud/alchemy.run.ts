// Imp's cloud: the shared resources every person's Imp runs on (docs/cloud.md). Nothing here is per person: a
// person's Imp is a Durable Object, which exists as soon as the Worker addresses it by the person's account.
//
//   pnpm --filter @imp/cloud run deploy   builds the shell (client/dist) and deploys the `prod` stage. CI does this on
//   every push to main (.github/workflows/cloud.yml, docs/cloud.md under Production). By hand it needs the checkout
//   set up (sh scripts/setup.sh), a Cloudflare profile (alchemy signs in on first use) and, in cloud/.env or the
//   environment:
//     GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   a Google OAuth web client whose redirect URI is <url>/api/auth/callback/google
//     IMP_CLOUD_URL                            the address people open, such as https://imp.example.com; a host on a zone
//                                              in the same Cloudflare account becomes the Worker's custom domain
//     INVITED_EMAILS                           who may create an account, comma-separated, while the cloud is invite-only
//     E2B_API_KEY                              the owner's E2B account, which every person's computer runs on
//   and, optionally:
//     COMPUTER_DAILY_MINUTES                   how long each person's computer may run a day (UTC), 120 when unset; 0
//                                              leaves the cloud without computers
//     COMPUTER_STOPPED_EMAILS                  whose computers the owner switched off, comma-separated
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import { COMPATIBILITY_DATE, COMPATIBILITY_FLAGS } from "./compatibility.ts";

/** Better Auth's users, sessions and Google accounts. */
export const AuthDb = Cloudflare.D1.Database("AuthDb", {
  migrations: "./migrations",
});

/**
 * The Worker's custom domain: IMP_CLOUD_URL's host, unless that is the Worker's own workers.dev address, which needs
 * none (and is all a first deploy can know, docs/cloud.md).
 */
const customDomain = Config.String("IMP_CLOUD_URL").pipe(
  Effect.map((url) => {
    const { hostname } = new URL(url);

    return hostname.endsWith(".workers.dev") ? undefined : hostname;
  })
);

export const Worker = Cloudflare.Worker(
  "Imp",
  customDomain.pipe(
    Effect.map((domain) => ({
      main: "./src/worker.ts",
      ...(domain && { domain }),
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
        // Each person's computer (src/computer.ts, docs/cloud.md): the owner's E2B account pays for all of them.
        E2B_API_KEY: Config.Redacted("E2B_API_KEY"),
        COMPUTER_DAILY_MINUTES: Config.String("COMPUTER_DAILY_MINUTES").pipe(
          Config.withDefault("120")
        ),
        COMPUTER_STOPPED_EMAILS: Config.String("COMPUTER_STOPPED_EMAILS").pipe(
          Config.withDefault("")
        ),
        // Signs each computer's agentd token, minted once like BETTER_AUTH_SECRET.
        MACHINE_SECRET: Alchemy.makeRandom("MachineSecret"),
        // Seals each person's data key, which encrypts their secrets in their Imp (src/vault.ts). Minted once and kept
        // in Alchemy's state: a new one would leave every saved secret unreadable.
        SECRETS_KEY: Alchemy.makeRandom("SecretsKey"),
        // Signs sessions. Minted once and kept in Alchemy's state, so a deploy never signs everyone out. makeRandom binds
        // the text itself; Random would bind the whole resource as a JSON object.
        BETTER_AUTH_SECRET: Alchemy.makeRandom("BetterAuthSecret"),
      },
    }))
  )
);

export default Alchemy.Stack(
  "imp-cloud",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const worker = yield* Worker;

    return { url: worker.url };
  })
);
