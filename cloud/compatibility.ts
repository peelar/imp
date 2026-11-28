// The Workers runtime behavior the Worker is built for, used by alchemy.run.ts and the tests alike, so the tests run on
// the runtime that ships. Better Auth uses Node.js APIs. Cloudflare turns them on by default from 2026-08-04, but
// Miniflare's workerd still needs the flag, so it is named for both.
export const COMPATIBILITY_DATE = "2026-08-06";
export const COMPATIBILITY_FLAGS = ["nodejs_compat"];
