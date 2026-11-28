// One person's Imp: a Durable Object named by their account, so their data lives in its storage and no one else's
// request reaches it. The Worker sends it only requests it signed in (worker.ts), and the object also remembers whose
// it is and refuses any other account, so a routing mistake can't show one person another's Imp.
//
// It serves the shell's API as a self-hosted host does (host/src/http.ts): /api/live/<source> streams an answer,
// /api/call/<name> makes a change, /api/image/… is an image the person sent. The parts behind it are in parts.ts. A
// turn can outlive the request that started it: the harness says when it has work, and the object keeps an alarm armed
// for it, so an evicted object wakes on the alarm and resumes it.
import { DurableObject } from "cloudflare:workers";
import type { Wake } from "@earendil-works/pi-durable";
import { isJsonValue } from "@earendil-works/chord/json";
import type { Json } from "../../sdk/app.ts";
import { type Answer, liveResponse } from "../../host/src/live/live.ts";
import { openImp, type OpenImp } from "./parts.ts";

/** The header the Worker puts the signed-in account in. The Worker removes it from what the browser sent. */
export const ACCOUNT_HEADER = "x-imp-account";

/** A recovery heartbeat while work runs: an object lost mid-turn wakes within this. */
const HEARTBEAT_MS = 60_000;

/** The shell's arguments: a JSON list, and an empty one for anything else. */
function argumentList(written: string): Json[] {
  try {
    const value: unknown = JSON.parse(written);

    return isJsonValue(value) && Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

const json = (value: Answer, status = 200) =>
  Response.json(value, { status, headers: { "cache-control": "no-store" } });

type ImpEnv = { readonly LOADER: WorkerLoader };

export class Imp extends DurableObject<ImpEnv> {
  #imp: Promise<OpenImp> | undefined;

  /** Opens the person's Imp once per instance, and resumes work a lost instance left and sleeps that are due. */
  async #open(): Promise<OpenImp> {
    this.#imp ??= (async () => {
      const imp = await openImp({
        ctx: this.ctx,
        loader: this.env.LOADER,
        onWake: (wake) => {
          // A failed alarm write resets the object; it arms again when it next starts.
          this.#arm(wake).catch(() => {
            this.ctx.abort("Alarm write failed");
          });
        },
      });

      await this.#arm({ ...imp.harness.wake(), active: true });
      imp.harness.resume();

      return imp;
    })();

    // A failed open is tried again by the next request.
    this.#imp.catch(() => {
      this.#imp = undefined;
    });

    return await this.#imp;
  }

  async #arm(wake: Wake) {
    const heartbeat = wake.active ? Date.now() + HEARTBEAT_MS : undefined;

    const at =
      heartbeat === undefined || wake.at === undefined
        ? (heartbeat ?? wake.at)
        : Math.min(heartbeat, wake.at);

    await (at === undefined
      ? this.ctx.storage.deleteAlarm()
      : this.ctx.storage.setAlarm(at));
  }

  override async alarm(): Promise<void> {
    const imp = await this.#open();

    await this.#arm({ ...imp.harness.wake(), active: true });
    imp.harness.resume();
  }

  override async fetch(request: Request): Promise<Response> {
    const account = request.headers.get(ACCOUNT_HEADER);

    if (!account) {
      return json({ error: "No account." }, 401);
    }

    const owner = await this.ctx.storage.get<string>("owner");

    if (owner === undefined) {
      await this.ctx.storage.put("owner", account);
    } else if (owner !== account) {
      return json({ error: "This Imp belongs to someone else." }, 403);
    }

    const url = new URL(request.url);

    if (url.pathname === "/api/me") {
      return json({ account });
    }

    return await this.#serve(request, url);
  }

  async #serve(request: Request, url: URL): Promise<Response> {
    const imp = await this.#open();
    const [, live] = /^\/api\/live\/(\w+)$/.exec(url.pathname) ?? [];

    if (live !== undefined) {
      const source = imp.live(
        live,
        argumentList(url.searchParams.get("args") ?? "[]")
      );

      return source
        ? liveResponse(imp.topics, source)
        : json({ error: `no source ${live}` }, 404);
    }

    const [, name] = /^\/api\/call\/(\w+)$/.exec(url.pathname) ?? [];

    if (name !== undefined) {
      return await this.#call(imp, name, request);
    }

    const [, conversation = "", entry = "", nth = ""] =
      /^\/api\/image\/(\d+)\/(\d+)\/(\d+)$/.exec(url.pathname) ?? [];

    if (conversation) {
      const image = await imp.image(conversation, Number(entry), Number(nth));

      return image
        ? new Response(
            Uint8Array.from(atob(image.data), (c) => c.codePointAt(0) ?? 0),
            {
              headers: {
                "content-type": image.mimeType,
                "cache-control": "private, max-age=31536000, immutable",
              },
            }
          )
        : json({ error: "no such image" }, 404);
    }

    return json({ error: "not found" }, 404);
  }

  async #call(imp: OpenImp, name: string, request: Request) {
    // JSON only: a cross-site form cannot send it without the browser asking first.
    if (
      request.method !== "POST" ||
      !request.headers.get("content-type")?.startsWith("application/json")
    ) {
      return json({ error: "JSON only" }, 415);
    }

    const call = imp.call(name);

    if (!call) {
      return json({ error: `no mutation ${name}` }, 404);
    }

    // A message can start a turn: the alarm is armed before it, and `onWake` moves it after the commit.
    await this.#arm({ ...imp.harness.wake(), active: true });

    return json(await call(argumentList((await request.text()) || "[]")));
  }
}
