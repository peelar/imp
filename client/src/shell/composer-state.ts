// What the person is writing to the imp: the draft, the images going with it, and dictation into it. One draft serves
// both composers (the chat's page and the chat beside an app), as the person sees one conversation in both.
//
// Images are shrunk once, when attached, to what the model takes: 2048 pixels on the longer side and at most 3.5 MB,
// so their base64 stays under the host's 5 MB. A PNG stays one, so a screenshot's text stays sharp; any other picture
// becomes a JPEG.
import { useCallback, useEffect, useRef, useState } from "react";
import { useDictation } from "./dictation.ts";
import { call } from "./live.ts";
import type { Reply } from "./types.ts";

export type Attachment = {
  readonly id: string;
  /** What the composer shows: the shrunk image, in this page only. */
  readonly url: string;
  readonly data: string;
  readonly mimeType: string;
};

const MAX_IMAGES = 4;
const MAX_SIDE = 2048;
const MAX_BYTES = 3_500_000;
const TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/heic", "image/heif"]);

/** Dictated words added to the end of a draft, a space between them. */
export const withSpoken = (draft: string, spoken: string) =>
  spoken.trim() === ""
    ? draft
    : draft === "" || draft.endsWith(" ") || draft.endsWith("\n")
      ? `${draft}${spoken.trim()}`
      : `${draft} ${spoken.trim()}`;

const base64Of = async (blob: Blob) =>
  await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => {
      resolve(String(reader.result).replace(/^[^,]*,/, ""));
    });
    reader.addEventListener("error", () => {
      reject(reader.error ?? new Error("The image could not be read."));
    });
    reader.readAsDataURL(blob);
  });

const encode = async (canvas: HTMLCanvasElement, type: string, quality: number) =>
  await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("The image could not be encoded."));
        }
      },
      type,
      quality
    );
  });

let made = 0;

/** One attached file as an image the model takes. */
async function shrink(file: File): Promise<Attachment> {
  if (!TYPES.has(file.type)) {
    throw new Error("not an image");
  }

  const bitmap = await createImageBitmap(file);
  const png = file.type === "image/png";
  let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  let blob: Blob | undefined;

  // Smaller until it fits: a PNG by its size, a JPEG by its quality first.
  for (let step = 0; step < 6 && (!blob || blob.size > MAX_BYTES); step += 1) {
    const canvas = document.createElement("canvas");

    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // oxlint-disable-next-line no-await-in-loop -- each try depends on how big the last one came out.
    blob = await encode(canvas, png ? "image/png" : "image/jpeg", png ? 1 : 0.88 - step * 0.1);
    scale *= 0.8;
  }

  bitmap.close();

  if (!blob || blob.size > MAX_BYTES) {
    throw new Error("too large");
  }

  made += 1;

  return { id: `image-${made}`, url: URL.createObjectURL(blob), data: await base64Of(blob), mimeType: blob.type };
}

export type Composer = ReturnType<typeof useComposer>;

/**
 * The composer's state. `onSent` runs once the host took a message, such as to scroll to its end; a send that never
 * reaches the host puts the message back in the box.
 */
export function useComposer() {
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<readonly Attachment[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const dictation = useDictation(
    useCallback((heard: string) => {
      setDraft((now) => withSpoken(now, heard));
    }, [])
  );
  const said = withSpoken(draft, dictation.interim).trim();
  const sendable = (said !== "" || attachments.length > 0) && !attaching && !sending;
  const latest = useRef({ draft, attachments });

  latest.current = { draft, attachments };

  const attach = useCallback(async (files: readonly File[]) => {
    const room = MAX_IMAGES - latest.current.attachments.length;

    if (files.length === 0) {
      return;
    }

    setAttaching(true);
    setAttachError("");

    const results = await Promise.allSettled(files.slice(0, Math.max(0, room)).map(shrink));
    const images = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    const left = results.length - images.length;

    setAttachments((now) => [...now, ...images].slice(0, MAX_IMAGES));
    setAttaching(false);
    setAttachError(
      left > 0
        ? `${left === 1 ? "One file" : `${left} files`} couldn't be attached: Imp takes PNG, JPEG, GIF, WebP and HEIC images.`
        : files.length > room
          ? "A message takes up to four images."
          : ""
    );
  }, []);

  const detach = useCallback((id: string) => {
    setAttachments((now) => now.filter((image) => image.id !== id));
  }, []);

  /** Sends what is written, and what dictation heard so far, to the chat beside `beside` (\"\" for the chat's page). */
  const send = useCallback(
    async (beside: string, text?: string) => {
      const message = text ?? said;
      const images = text === undefined ? latest.current.attachments : [];

      if ((message === "" && images.length === 0) || sending) {
        return false;
      }

      setSending(true);
      setSendError("");
      if (text === undefined) {
        setDraft("");
        setAttachments([]);
        dictation.hush();
      }

      const reply = await call<Reply>("chatSend", [
        message,
        beside,
        images.map(({ data, mimeType }) => ({ type: "image", data, mimeType })),
      ]).catch(() => undefined);

      setSending(false);
      if (!reply) {
        setSendError("Your imp couldn't be reached, so that wasn't sent. Send it again in a moment.");
        // Put back what was sent, unless the person started something new meanwhile.
        if (text === undefined && latest.current.draft.trim() === "" && latest.current.attachments.length === 0) {
          setDraft(message);
          setAttachments(images);
        }
      } else if (!reply.ok) {
        setSendError(reply.error);
      }

      return reply?.ok === true;
    },
    [said, sending, dictation]
  );

  // A new chat starts empty: what was typed for the last one stays behind with it.
  const clear = useCallback(() => {
    setDraft("");
    setAttachments([]);
    setSendError("");
  }, []);

  useEffect(
    () => () => {
      for (const image of latest.current.attachments) {
        URL.revokeObjectURL(image.url);
      }
    },
    []
  );

  const error = sendError || attachError || dictation.error;

  return { draft, setDraft, attachments, attaching, attach, detach, send, sending, sendable, said, error, dictation, clear };
}
