// The chat's composer, split from chat.tsx: image attachments, interactive screen-region capture in the Mac app,
// model selector, dictation, and send/stop controls. Both the full chat and the side panel beside an app render it.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Select } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { call } from "../../app/live.ts";
import { native } from "../../app/native.ts";
import { KeyBadge } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import { runOn, send } from "../../app/use-call.ts";

function Attachments({ prefix }: { readonly prefix: string }) {
  const { composer } = useShell();

  return (
    <div className="s-attachments" data-testid={`${prefix}attachments`}>
      {composer.attachments.map((image) => (
        <div className="s-attachment" key={image.id}>
          <img alt="Attached, not sent yet" src={image.url} />
          <button
            aria-label="Remove the image"
            className="s-detach"
            data-testid={`${prefix}detach`}
            onClick={() => {
              composer.detach(image.id);
            }}
            type="button"
          >
            <Icon name="close" size={10} />
          </button>
        </div>
      ))}
      {composer.attaching && (
        <output
          aria-label="Attaching an image"
          className="s-attaching"
          data-testid={`${prefix}attaching`}
        >
          <Icon name="image" tone="faint" />
        </output>
      )}
    </div>
  );
}

/** Stops the imp's work on the conversation, once at a time. */
function StopButton({ prefix }: { readonly prefix: string }) {
  const { keys } = useShell();
  const stopping = useRef(false);

  return (
    <button
      aria-keyshortcuts="Meta+."
      aria-label="Stop"
      className="s-send s-stop"
      data-testid={`${prefix}stop`}
      onClick={() => {
        if (stopping.current) {
          return;
        }

        stopping.current = true;

        const stop = async () => {
          try {
            await call("chatStop");
          } catch (cause) {
            console.warn("chatStop:", cause);
          }

          stopping.current = false;
        };

        runOn("chatStop", stop());
      }}
      type="button"
    >
      <Icon name="stop" size={12} />
      {keys && <KeyBadge at="end" chord="Meta+." />}
    </button>
  );
}

/** Mac-only interactive screen-region capture button beside the image picker. */
function CaptureButton({
  prefix,
  disabled,
}: {
  readonly prefix: string;
  readonly disabled: boolean;
}) {
  const { composer } = useShell();
  const mac = native;

  if (!mac) {
    return null;
  }

  return (
    <button
      aria-label="Capture screen region"
      className="s-tool"
      data-testid={`${prefix}capture`}
      disabled={disabled}
      onClick={() => {
        const capture = async () => {
          const image = await mac.captureScreen();

          if (image.ok) {
            await composer.attachCaptured(image);
          }
        };

        runOn("captureScreen", capture());
      }}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      type="button"
    >
      <Icon name="camera" />
    </button>
  );
}

/** The composer's foot: attach, capture, the model, dictate, and send or stop. */
function ComposerTools({
  prefix,
  compact,
  beside,
}: {
  readonly prefix: string;
  readonly compact: boolean;
  readonly beside: string;
}) {
  const { composer, chat, account } = useShell();
  const picker = useRef<HTMLInputElement>(null);
  const { dictation } = composer;
  const full = composer.attachments.length >= 4;

  return (
    <div className="s-composer-tools">
      <button
        aria-label="Attach an image"
        className="s-tool s-attach"
        data-testid={`${prefix}attach`}
        disabled={full}
        onClick={() => picker.current?.click()}
        onMouseDown={(event) => {
          event.preventDefault();
        }}
        type="button"
      >
        <Icon name="attach" />
      </button>
      <CaptureButton disabled={full} prefix={prefix} />
      <input
        accept="image/png,image/jpeg,image/gif,image/webp,image/heic"
        aria-label="Choose images"
        className="s-hidden"
        data-testid={`${prefix}images`}
        multiple
        onChange={(event) => {
          runOn("attach", composer.attach([...(event.target.files ?? [])]));
          event.target.value = "";
        }}
        ref={picker}
        type="file"
      />
      {account.models.length > 1 && (
        <div className={compact ? "s-model s-compact" : "s-model"}>
          <Select
            label="Model"
            onChange={(id) => {
              send("accountChooseModel", id);
            }}
            options={account.models}
            testId={`${prefix}model`}
            value={account.model}
          />
        </div>
      )}
      <span className="s-grow" />
      {(dictation.available || dictation.on) && (
        <button
          aria-label={dictation.on ? "Stop dictating" : "Dictate"}
          aria-pressed={dictation.on}
          className="s-tool s-dictate"
          data-testid={`${prefix}dictate`}
          onClick={() => {
            dictation.toggle();
          }}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          type="button"
        >
          <Icon name="microphone" />
        </button>
      )}
      {chat.busy &&
      composer.said === "" &&
      composer.attachments.length === 0 ? (
        <StopButton prefix={prefix} />
      ) : (
        <button
          aria-label="Send"
          className="s-send"
          data-testid={`${prefix}send`}
          disabled={!composer.sendable}
          onClick={() => {
            runOn("chatSend", composer.send(beside));
          }}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          type="button"
        >
          <Icon name="send" />
        </button>
      )}
    </div>
  );
}

/** Dictation listening, above the field: the words it is still unsure of, or that it listens. */
function Dictating({
  prefix,
  compact,
  heard,
}: {
  readonly prefix: string;
  readonly compact: boolean;
  readonly heard: string;
}) {
  return (
    <div className="s-dictation" data-testid={`${prefix}dictation`}>
      <span aria-hidden="true" className="k-mark k-mark-danger k-mark-6" />
      <span
        className={`${compact ? "t-body" : "t-lead"} t-italic ink-muted s-grow`}
        data-testid={`${prefix}dictation-heard`}
      >
        {heard || "Listening…"}
      </span>
    </div>
  );
}

/**
 * The square field the person writes in: images dropped on it or pasted into it go with the message, Enter sends and
 * Shift+Enter breaks the line. While dictation listens, the words it has not settled on show above it.
 */
export function Composer({
  prefix,
  compact,
  placeholder,
  beside,
}: {
  readonly prefix: string;
  readonly compact: boolean;
  readonly placeholder: string;
  /** The app the chat sits beside, which the message is about; "" for the chat's own page. */
  readonly beside: string;
}) {
  const { composer, keys } = useShell();
  const [over, setOver] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const sized = useRef<string | undefined>(undefined);

  // The field grows with what is written, up to a few lines: measured again when the draft changed.
  useLayoutEffect(() => {
    const element = field.current;

    if (element && sized.current !== composer.draft) {
      sized.current = composer.draft;
      element.style.height = "auto";
      element.style.height = `${Math.min(element.scrollHeight, 180)}px`;
    }
  });

  useEffect(() => {
    if (composer.dictation.on) {
      field.current?.focus();
    }
  }, [composer.dictation.on]);

  return (
    <div className="s-row s-composer-row">
      <div className="s-column s-stack s-gap-sm">
        {composer.error !== "" && (
          <p className="t-small ink-danger" data-testid={`${prefix}send-error`}>
            {composer.error}
          </p>
        )}
        {composer.dictation.on && (
          <Dictating
            compact={compact}
            heard={composer.dictation.interim}
            prefix={prefix}
          />
        )}
        <div
          className={`s-composer${over ? " s-over" : ""}${compact ? " s-compact" : ""}`}
          data-testid={`${prefix}composer-box`}
          onDragLeave={() => {
            setOver(false);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            runOn("attach", composer.attach([...event.dataTransfer.files]));
          }}
        >
          {keys && <KeyBadge at="start" chord="Meta+L" />}
          {(composer.attachments.length > 0 || composer.attaching) && (
            <Attachments prefix={prefix} />
          )}
          <textarea
            aria-label="Message"
            className="s-composer-field t-lead"
            data-testid={`${prefix}composer`}
            id={`${prefix}composer`}
            onChange={(event) => {
              composer.setDraft(event.target.value);
            }}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                runOn("chatSend", composer.send(beside));
              }
            }}
            onPaste={(event) => {
              const files = [...event.clipboardData.files];

              if (files.length > 0) {
                event.preventDefault();
                runOn("attach", composer.attach(files));
              }
            }}
            placeholder={placeholder}
            ref={field}
            rows={1}
            value={composer.draft}
          />
          <ComposerTools beside={beside} compact={compact} prefix={prefix} />
        </div>
      </div>
    </div>
  );
}
