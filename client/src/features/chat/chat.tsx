// The chat's transcript: a conversation's messages, activity lines, and streamed Markdown answers. The chat's page
// shows it full width; the panel beside an app shows it `compact`, as the same conversation. The composer lives in
// composer.tsx.
import { type ReactNode, useLayoutEffect, useRef } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Icon } from "../../kit/icon.tsx";
import { openURL } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { ChatMessage } from "../../app/types.ts";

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
