// What the shell and an app's frame say to each other over postMessage. The frame is sandboxed without an origin of its
// own, so this is its only way out: the shell checks every message against these shapes and answers only its own frame.
import {
  arr,
  bool,
  compile,
  int,
  lit,
  map,
  nul,
  num,
  obj,
  opt,
  recursive,
  type Static,
  str,
  union,
  unknown,
} from "@earendil-works/pi-schema";
import type { Json, Reply } from "../kit/data.tsx";

/** From the frame. */
export type FrameMessage =
  | { readonly type: "ready" }
  | {
      readonly type: "read";
      readonly id: number;
      readonly name: string;
      readonly args: Json[];
    }
  | { readonly type: "unread"; readonly id: number }
  | {
      readonly type: "write";
      readonly id: number;
      readonly name: string;
      readonly args: Json[];
    }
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

export const isText = (value: unknown): value is string =>
  typeof value === "string";

/** A value as JSON carries it: what an app may send as an operation's arguments, and what a read answers. */
const json = recursive<Json>("json", (self) =>
  union([nul(), bool(), num(), str(), arr(self), map(self)])
);

/** Whether a value is JSON: what the host's answers are, parsed. */
export const isJson = compile(json).check;

/** Whether a value is a list of JSON values: a call's or a read's arguments. */
export const isJsonList = compile(arr(json)).check;

const id = int({
  minimum: Number.MIN_SAFE_INTEGER,
  maximum: Number.MAX_SAFE_INTEGER,
});

/** An operation's name, as an app's server.ts declares it. */
const name = str({ pattern: "^[A-Za-z][A-Za-z0-9_]{0,63}$" });

// A message may carry fields it does not need; the shell and the frame read only those they know.
const extra = { open: true } as const;

const fromFrame = union([
  obj({ type: lit("ready") }, extra),
  obj({ type: lit("read"), id, name, args: arr(json) }, extra),
  obj({ type: lit("write"), id, name, args: arr(json) }, extra),
  obj({ type: lit("unread"), id }, extra),
  obj({ type: lit("open"), url: str({ pattern: "^https?://" }) }, extra),
  obj({ type: lit("failed"), why: str() }, extra),
]);

const fromShell = union([
  obj({ type: lit("load"), code: str(), scheme: str(), assets: str() }, extra),
  obj({ type: lit("scheme"), scheme: str() }, extra),
  obj({ type: lit("answer"), id, value: json }, extra),
  obj({ type: lit("unanswered"), id, why: str() }, extra),
  obj(
    {
      type: lit("reply"),
      id,
      reply: obj({ ok: opt(unknown()), error: opt(unknown()) }, extra),
    },
    extra
  ),
]);

/** Whether a message is one the frame may send. */
export const isFromFrame = compile(fromFrame).check;

/** Whether a message is one the shell may send. */
export const isFromShell = compile(fromShell).check;

/** What the shell reads of a message from an app's frame. */
export function frameMessage(message: Static<typeof fromFrame>): FrameMessage {
  if (message.type === "ready") {
    return { type: message.type };
  }

  if (message.type === "read" || message.type === "write") {
    return {
      type: message.type,
      id: message.id,
      name: message.name,
      args: [...message.args],
    };
  }

  if (message.type === "unread") {
    return { type: message.type, id: message.id };
  }

  if (message.type === "open") {
    return { type: message.type, url: message.url };
  }

  return { type: message.type, why: message.why.slice(0, 2000) };
}

/** What the frame reads of a message from the shell. */
export function shellMessage(message: Static<typeof fromShell>): ShellMessage {
  if (message.type === "load") {
    return {
      type: message.type,
      code: message.code,
      scheme: message.scheme,
      assets: message.assets,
    };
  }

  if (message.type === "scheme") {
    return { type: message.type, scheme: message.scheme };
  }

  if (message.type === "answer") {
    return { type: message.type, id: message.id, value: message.value };
  }

  if (message.type === "unanswered") {
    return { type: message.type, id: message.id, why: message.why };
  }

  const { ok, error } = message.reply;

  return {
    type: message.type,
    id: message.id,
    reply: { ok: ok === true, error: isText(error) ? error : "" },
  };
}
