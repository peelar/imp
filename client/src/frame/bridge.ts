// What the shell and an app's frame say to each other over postMessage. The frame is sandboxed without an origin of its
// own, so this is its only way out: the shell checks every message against these shapes and answers only its own frame.
import type { Json, Reply } from "../kit/data.tsx";

/** From the frame. */
export type FrameMessage =
  | { readonly type: "ready" }
  | { readonly type: "read"; readonly id: number; readonly name: string; readonly args: Json[] }
  | { readonly type: "unread"; readonly id: number }
  | { readonly type: "write"; readonly id: number; readonly name: string; readonly args: Json[] }
  | { readonly type: "open"; readonly url: string }
  | { readonly type: "failed"; readonly why: string };

/** From the shell. */
export type ShellMessage =
  | {
      readonly type: "load";
      /** The screen's script (/api/screen/<id>), which defines `__impScreen`. */
      readonly code: string;
      readonly scheme: string;
      /** Where the frame loads Imp's art from: the shell's origin. */
      readonly assets: string;
    }
  | { readonly type: "scheme"; readonly scheme: string }
  | { readonly type: "answer"; readonly id: number; readonly value: Json }
  | { readonly type: "unanswered"; readonly id: number; readonly why: string }
  | { readonly type: "reply"; readonly id: number; readonly reply: Reply };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === "string";

const isId = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value);

/** Whether a value crosses as JSON does: what an app may send as an operation's arguments. */
export function isJson(value: unknown, depth = 0): value is Json {
  if (depth > 32) {
    return false;
  }

  if (value === null || ["boolean", "string"].includes(typeof value)) {
    return true;
  }

  if (typeof value === "number") {
    return Number.isFinite(value);
  }

  if (Array.isArray(value)) {
    return value.every((item) => isJson(item, depth + 1));
  }

  return isRecord(value) && Object.values(value).every((item) => isJson(item, depth + 1));
}

const isName = (value: unknown): value is string =>
  isText(value) && /^[a-z]\w{0,63}$/i.test(value);

/** A message from an app's frame, checked; undefined for anything else. */
export function frameMessage(data: unknown): FrameMessage | undefined {
  if (!isRecord(data)) {
    return undefined;
  }

  const { type, id, name, args, url, why } = data;
  const call = isId(id) && isName(name) && Array.isArray(args) && args.every((arg) => isJson(arg));

  if (type === "ready") {
    return { type };
  }

  if ((type === "read" || type === "write") && call) {
    // SAFETY: `call` checked each argument is JSON.
    return { type, id, name, args: args as Json[] };
  }

  if (type === "unread" && isId(id)) {
    return { type, id };
  }

  if (type === "open" && isText(url) && /^https?:\/\//.test(url)) {
    return { type, url };
  }

  if (type === "failed" && isText(why)) {
    return { type, why: why.slice(0, 2000) };
  }

  return undefined;
}

/** A message from the shell, checked; undefined for anything else. */
export function shellMessage(data: unknown): ShellMessage | undefined {
  if (!isRecord(data)) {
    return undefined;
  }

  const { type, id, code, scheme, assets, value, why, reply } = data;

  if (type === "load" && isText(code) && isText(scheme) && isText(assets)) {
    return { type, code, scheme, assets };
  }

  if (type === "scheme" && isText(scheme)) {
    return { type, scheme };
  }

  if (type === "answer" && isId(id) && isJson(value)) {
    return { type, id, value };
  }

  if (type === "unanswered" && isId(id) && isText(why)) {
    return { type, id, why };
  }

  if (type === "reply" && isId(id) && isRecord(reply)) {
    return {
      type,
      id,
      reply: { ok: reply["ok"] === true, error: isText(reply["error"]) ? reply["error"] : "" },
    };
  }

  return undefined;
}
