// One person's Imp: a Durable Object named by their account, so their data lives in its storage and no one else's
// request reaches it. The Worker sends it only requests it signed in (worker.ts), and the object also remembers whose
// it is and refuses any other account, so a routing mistake can't show one person another's Imp.
//
// The host's parts move in here one by one (docs/cloud.md). Until the conversation does, it answers who it belongs to
// and says that it is not ready.
import { DurableObject } from "cloudflare:workers";

/** The header the Worker puts the signed-in account in. The Worker removes it from what the browser sent. */
export const ACCOUNT_HEADER = "x-imp-account";

export class Imp extends DurableObject {
  override async fetch(request: Request): Promise<Response> {
    const account = request.headers.get(ACCOUNT_HEADER);

    if (!account) {
      return Response.json({ error: "No account." }, { status: 401 });
    }

    const owner = await this.ctx.storage.get<string>("owner");

    if (owner === undefined) {
      await this.ctx.storage.put("owner", account);
    } else if (owner !== account) {
      return Response.json(
        { error: "This Imp belongs to someone else." },
        { status: 403 }
      );
    }

    const { pathname } = new URL(request.url);

    if (pathname === "/api/me") {
      return Response.json({ account });
    }

    return Response.json(
      {
        error:
          "Your Imp's account is ready, but Imp's cloud doesn't run the imp yet. Self-hosted Imp has everything today.",
      },
      { status: 503 }
    );
  }
}
