// What the person is writing to the imp: the draft, the images going with it, and dictation into it. One draft serves
// both composers (the chat's page and the chat beside an app), as the person sees one conversation in both.
//
// Images are shrunk once, when attached, to what the model takes: 2048 pixels on the longer side and at most 3.5 MB,
// so their base64 stays under the host's 5 MB. A PNG stays one, so a screenshot's text stays sharp; any other picture
// becomes a JPEG.
import { useCallback, useEffect, useRef, useState } from "react";
import { useDictation } from "./dictation.ts";
import { call } from "../../app/live.ts";
import type { CapturedImage } from "../../app/native.ts";
import type { Reply } from "../../app/types.ts";

type Attachment = {
  readonly id: string;
  /** What the composer shows: the shrunk image, as a data address. */
  readonly url: string;
  readonly data: string;
  readonly mimeType: string;
};

const MAX_IMAGES = 4;
const MAX_SIDE = 2048;
const MAX_BYTES = 3_500_000;

const TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/heic",
  "image/heif",
]);

/** Dictated words added to the end of a draft, a space between them. */
function withSpoken(draft: string, spoken: string) {
  const words = spoken.trim();

  if (words === "") {
    return draft;
  }

  const apart = draft === "" || draft.endsWith(" ") || draft.endsWith("\n");

  return apart ? `${draft}${words}` : `${draft} ${words}`;
}

const base64Of = async (blob: Blob) =>
  await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => {
      const { result } = reader;

      // readAsDataURL reads to a data address, never to bytes.
      if (result === null || result instanceof ArrayBuffer) {
        reject(new Error("The image could not be read."));
      } else {
        resolve(result.slice(result.indexOf(",") + 1));
      }
    });
    reader.addEventListener("error", () => {
      reject(reader.error ?? new Error("The image could not be read."));
    });
    reader.readAsDataURL(blob);
  });

const encode = async (
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
) =>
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
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // oxlint-disable-next-line no-await-in-loop -- each try depends on how big the last one came out.
    blob = await encode(
      canvas,
      png ? "image/png" : "image/jpeg",
      png ? 1 : 0.88 - step * 0.1
    );
    scale *= 0.8;
  }

  bitmap.close();

  if (!blob || blob.size > MAX_BYTES) {
    throw new Error("too large");
  }

  made += 1;

  const data = await base64Of(blob);

  return {
    id: `image-${made}`,
    url: `data:${blob.type};base64,${data}`,
    data,
    mimeType: blob.type,
  };
}

/** Why files were not attached: `left` of them were not images Imp takes, or there were more than a message takes. */
function attachTrouble(left: number, over: boolean) {
  if (left === 1) {
    return "One file couldn't be attached: Imp takes PNG, JPEG, GIF, WebP and HEIC images.";
  }

  if (left > 1) {
    return `${left} files couldn't be attached: Imp takes PNG, JPEG, GIF, WebP and HEIC images.`;
  }

  return over ? "A message takes up to four images." : "";
}

/** Sends a message and its images to the chat beside `beside`: the host's reply, or undefined when it was not reached. */
async function sendMessage(
  message: string,
  beside: string,
  images: readonly Attachment[]
): Promise<Reply | undefined> {
  let reply: Reply | undefined;

  try {
    reply = await call<Reply>("chatSend", [
      message,
      beside,
      images.map(({ data, mimeType }) => ({ type: "image", data, mimeType })),
    ]);
  } catch (cause) {
    console.warn("chatSend:", cause);
  }

  return reply;
}

/** Converts a base64 screen capture or Dock-dropped image payload into a File for `attach`. */
function fileFromCapture(image: Extract<CapturedImage, { readonly ok: true }>) {
  const raw = atob(image.data);
  const bytes = new Uint8Array(raw.length);

  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.codePointAt(i) ?? 0;
  }

  return new File([bytes], image.name, { type: image.mimeType });
}

export type Composer = ReturnType<typeof useComposer>;

function useAttachments() {
  const [attachments, setAttachments] = useState<readonly Attachment[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState("");
  const count = useRef(0);

  useEffect(() => {
    count.current = attachments.length;
  });

  const attach = useCallback(async (files: readonly File[]) => {
    const room = MAX_IMAGES - count.current;

    if (files.length === 0) {
      return;
    }

    setAttaching(true);
    setAttachError("");

    const results = await Promise.allSettled(
      files.slice(0, Math.max(0, room)).map(shrink)
    );

    const images = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : []
    );

    const left = results.length - images.length;

    setAttachments((now) => [...now, ...images].slice(0, MAX_IMAGES));
    setAttaching(false);
    setAttachError(attachTrouble(left, files.length > room));
  }, []);

  const detach = useCallback((id: string) => {
    setAttachments((now) => now.filter((image) => image.id !== id));
  }, []);

  const attachCaptured = useCallback(
    async (image: CapturedImage) => {
      if (image.ok) {
        await attach([fileFromCapture(image)]);
      }
    },
    [attach]
  );

  return {
    attachments,
    setAttachments,
    attaching,
    attachError,
    attach,
    attachCaptured,
    detach,
  };
}

/**
 * The composer's state. `onSent` runs once the host took a message, such as to scroll to its end; a send that never
 * reaches the host puts the message back in the box.
 */
export function useComposer() {
  const [draft, setDraft] = useState("");

  const {
    attachments,
    setAttachments,
    attaching,
    attachError,
    attach,
    attachCaptured,
    detach,
  } = useAttachments();

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");

  const dictation = useDictation(
    useCallback((heard: string) => {
      setDraft((now) => withSpoken(now, heard));
    }, [])
  );

  const said = withSpoken(draft, dictation.interim).trim();

  const sendable =
    (said !== "" || attachments.length > 0) && !attaching && !sending;

  const latest = useRef({ draft, attachments });

  // What the draft and the images are now, for an attach or a send that finishes after this render.
  useEffect(() => {
    latest.current = { draft, attachments };
  });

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

      const reply = await sendMessage(message, beside, images);

      setSending(false);

      if (!reply) {
        setSendError(
          "Your imp couldn't be reached, so that wasn't sent. Send it again in a moment."
        );

        // Put back what was sent, unless the person started something new meanwhile.
        if (
          text === undefined &&
          latest.current.draft.trim() === "" &&
          latest.current.attachments.length === 0
        ) {
          setDraft(message);
          setAttachments(images);
        }
      } else if (!reply.ok) {
        setSendError(reply.error);
      }

      return reply?.ok === true;
    },
    [said, sending, dictation, setAttachments]
  );

  // A new chat starts empty: what was typed for the last one stays behind with it.
  const clear = useCallback(() => {
    setDraft("");
    setAttachments([]);
    setSendError("");
  }, [setAttachments]);

  const error = sendError || attachError || dictation.error;

  return {
    draft,
    setDraft,
    attachments,
    attaching,
    attach,
    attachCaptured,
    detach,
    send,
    sending,
    sendable,
    said,
    error,
    dictation,
    clear,
  };
}
