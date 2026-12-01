// The chat: a conversation's transcript, and the composer that writes to it, with images and dictation. The chat's page
// shows them full width; the panel beside an app shows them `compact`, as the same conversation.
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Icon } from "../../kit/icon.tsx";
import { Select } from "../../kit/controls.tsx";
import { call } from "../../app/live.ts";
import { KeyBadge, openURL } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { ChatMessage } from "../../app/types.ts";
import { runOn, send } from "../../app/use-call.ts";

const MARKDOWN_PLUGINS = [remarkGfm];

/** A link in an answer: it opens in the person's browser. */
function AnswerLink({
  href,
  children,
}: {
  readonly href?: string;
  readonly children?: ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();

        if (href && /^https?:/.test(href)) {
          openURL(href);
        }
      }}
      rel="noreferrer"
      target="_blank"
    >
      {children}
    </a>
  );
}

const MARKDOWN_COMPONENTS = { a: AnswerLink };

/** An assistant's answer, in Markdown; its links open in the person's browser. */
function Answer({
  text,
  testId,
}: {
  readonly text: string;
  readonly testId: string;
}) {
  return (
    <div className="s-markdown t-lead" data-testid={testId}>
      <Markdown
        components={MARKDOWN_COMPONENTS}
        remarkPlugins={MARKDOWN_PLUGINS}
      >
        {text}
      </Markdown>
    </div>
  );
}

function UserMessage({
  m,
  prefix,
  compact,
}: {
  readonly m: ChatMessage;
  readonly prefix: string;
  readonly compact: boolean;
}) {
  return (
    <div className={`s-user${compact ? " s-compact" : ""}`}>
      {m.images.length > 0 && (
        <div
          className="s-user-images"
          data-testid={`${prefix}message-images-${m.id}`}
        >
          {m.images.map((src) => (
            <a
              aria-label="Open the image"
              href={src}
              key={src}
              rel="noreferrer"
              target="_blank"
            >
              <img alt="Sent with your message" src={src} />
            </a>
          ))}
        </div>
      )}
      {m.text !== "" && (
        <p
          className={`s-user-text ${compact ? "t-body" : "t-lead"}`}
          data-testid={`${prefix}message-${m.id}`}
        >
          {m.text}
        </p>
      )}
    </div>
  );
}

function Activity({
  m,
  prefix,
}: {
  readonly m: ChatMessage;
  readonly prefix: string;
}) {
  return (
    <div className="s-activity" data-testid={`${prefix}message-${m.id}`}>
      <div
        className={`s-activity-head${m.failed ? " ink-danger" : " ink-muted"}`}
      >
        <Icon name={m.failed ? "alert" : m.icon} size={13} />
        <span
          className={`t-label one-line s-activity-title${m.failed ? " ink-danger" : " ink-strong"}`}
        >
          {m.title}
        </span>
        {m.detail !== "" && (
          <span className="t-mono ink-muted one-line s-grow">{m.detail}</span>
        )}
      </div>
      {m.failed && m.text !== "" && (
        <p
          className="t-small ink-muted s-activity-why wrap-anywhere"
          data-testid={`${prefix}message-why-${m.id}`}
        >
          {m.text}
        </p>
      )}
    </div>
  );
}

function Message({
  m,
  prefix,
  compact,
}: {
  readonly m: ChatMessage;
  readonly prefix: string;
  readonly compact: boolean;
}) {
  if (m.role === "user") {
    return <UserMessage compact={compact} m={m} prefix={prefix} />;
  }

  if (m.role === "activity") {
    return <Activity m={m} prefix={prefix} />;
  }

  if (m.role === "thinking") {
    return (
      <output
        aria-label="Your imp is working"
        className="s-thinking"
        data-testid={`${prefix}thinking`}
      >
        <span className="pulses" />
        <span className="pulses" />
        <span className="pulses" />
      </output>
    );
  }

  if (m.role === "error") {
    return (
      <div className="s-error-row" data-testid={`${prefix}message-${m.id}`}>
        <Icon name="alert" tone="danger" />
        <p className="t-body wrap-anywhere">{m.text}</p>
      </div>
    );
  }

  return <Answer testId={`${prefix}message-${m.id}`} text={m.text} />;
}

/**
 * The conversation's rows. It keeps to its end while the person is there, as a new row or a streamed answer arrives,
 * and leaves them where they are when they scrolled up to read.
 */
export function Transcript({
  prefix,
  compact,
}: {
  readonly prefix: string;
  readonly compact: boolean;
}) {
  const { chat } = useShell();
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const lastId = chat.messages.at(-1)?.id ?? "";
  const shown = useRef(chat.current);

  useLayoutEffect(() => {
    const element = list.current;

    // A conversation opened anew starts at its end.
    if (shown.current !== chat.current) {
      shown.current = chat.current;
      atEnd.current = true;
    }

    if (element && atEnd.current) {
      element.scrollTop = element.scrollHeight;
    }
  });

  return (
    <div
      className="s-transcript"
      data-testid={`${prefix}transcript`}
      id={`${prefix}transcript`}
      onScroll={(event) => {
        const element = event.currentTarget;

        atEnd.current =
          element.scrollHeight - element.scrollTop - element.clientHeight < 48;
      }}
      ref={list}
    >
      {chat.messages.map((m) => (
        <div className="s-row" key={m.id}>
          <div className={`s-column${m.id === lastId ? " rises" : ""}`}>
            <Message compact={compact} m={m} prefix={prefix} />
          </div>
        </div>
      ))}
    </div>
  );
}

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

/** The composer's foot: attach, the model, dictate, and send or stop. */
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
