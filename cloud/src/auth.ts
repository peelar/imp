// Signing in to Imp's cloud: Better Auth with Google as the only way in, its tables in D1. Accounts are invite-only:
// a Google account whose email is not on the invite list can't create one. The Mac app can't keep the browser's
// cookie, so the bearer plugin also accepts the session token in an Authorization header. The Mac app gets one by a
// device code (RFC 8628): it shows a code, the person approves it in the browser at /mac, and the app's polling gets
// a session of its own.
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { bearer, deviceAuthorization } from "better-auth/plugins";

export type AuthEnv = {
  readonly DB: D1Database;
  readonly GOOGLE_CLIENT_ID: string;
  readonly GOOGLE_CLIENT_SECRET: string;
  readonly IMP_CLOUD_URL: string;
  readonly INVITED_EMAILS: string;
  readonly BETTER_AUTH_SECRET: string;
};

/** The only client a device code is for: the Mac app. */
const MAC_CLIENT = "imp-mac";

/** How long a browser's session is kept in its signed cookie before the Worker asks D1 again. */
const SESSION_CACHE_SECONDS = 5 * 60;

/** Where the person approves the Mac app's code (worker.ts). */
export const MAC_PAGE = "/mac";

/** The emails on the invite list, compared without case or spaces. */
export const invited = (list: string, email: string) =>
  list
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.trim().toLowerCase());

/** Better Auth for one request's environment: Workers hand bindings to the request, not to the module. */
export function auth(env: AuthEnv) {
  return betterAuth({
    baseURL: env.IMP_CLOUD_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    trustedOrigins: [new URL(env.IMP_CLOUD_URL).origin],
    // D1 runs in one region, a round trip away from most people, and the Worker asks for the session on every request.
    // A signed cookie keeps a browser's session for five minutes, so most requests never ask D1; a session ended
    // elsewhere still lets that browser in until its cookie runs out.
    session: { cookieCache: { enabled: true, maxAge: SESSION_CACHE_SECONDS } },
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        prompt: "select_account",
      },
    },
    plugins: [
      bearer(),
      deviceAuthorization({
        verificationUri: MAC_PAGE,
        expiresIn: "15m",
        interval: "5s",
        validateClient: (clientId) => clientId === MAC_CLIENT,
      }),
    ],
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      // Better Auth would read D1's tables on every request, since each builds its own instance. A deploy applies the
      // migrations (alchemy.run.ts), so the schema is known.
      database: { validateSchema: false },
    },
    databaseHooks: {
      user: {
        create: {
          async before(user) {
            if (!invited(env.INVITED_EMAILS, user.email)) {
              throw new APIError("FORBIDDEN", {
                message:
                  "Imp's cloud is invite-only for now, and this Google account isn't invited.",
              });
            }

            return { data: user };
          },
        },
      },
    },
  });
}
