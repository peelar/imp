// The sidebar, tinted beside the page: New chat, its places (Home, Tricks, App directory), the threads, the apps on a
// wide window, and the conversations, with the archived ones folded at its foot. The open place is the page's paper
// with an ink bar down its left.
import { type ReactNode, useState } from "react";
import { Icon } from "../kit/icon.tsx";
import { Mark } from "../kit/layout.tsx";
import { useShell } from "./shell.ts";
import type { ChatSummary } from "./types.ts";
import { send } from "./use-call.ts";

function PlaceEntry({
  id,
  label,
  symbol,
  count = 0,
  selected,
  onPress,
}: {
  readonly id: string;
  readonly label: string;
  readonly symbol: string;
  readonly count?: number;
  readonly selected: boolean;
  readonly onPress: () => void;
}) {
  return (
    <button
      aria-pressed={selected}
      className="s-place"
      data-testid={`${id}-entry`}
      onClick={onPress}
      type="button"
    >
      <Icon name={symbol} size={15} />
      <span className="t-body s-grow">{label}</span>
      {count > 0 && (
        <span className="t-label" data-testid={`${id}-count`}>
          {count}
        </span>
      )}
    </button>
  );
}

/**
 * One conversation, by its first message, with a pulsing mark while the imp is at work in it. Pointing at it shows its
 * one action, Archive (Restore under Archived), at its end; a touch screen always shows it.
 */
function ChatEntry({
  prefix,
  index,
  conversation,
  verb,
}: {
  readonly prefix: string;
  readonly index: number;
  readonly conversation: ChatSummary;
  readonly verb: "Archive" | "Restore";
}) {
  const { chat, place, touch, showChat } = useShell();
  const selected = place.page === "chat" && conversation.id === chat.current;

  return (
    <div
      aria-current={selected ? "true" : undefined}
      className={`s-chat-entry${touch ? " s-touch" : ""}`}
      data-testid={`${prefix}conversation-row-${index}`}
    >
      <button
        aria-pressed={selected}
        className="s-chat-entry-main"
        data-testid={`${prefix}conversation-${index}`}
        onClick={() => {
          showChat(conversation.id);
        }}
        type="button"
      >
        <span className="t-body one-line">{conversation.title}</span>
        {conversation.working && (
          <Mark
            label="Imp at work"
            pulse
            testId={`${prefix}conversation-working-${index}`}
          />
        )}
      </button>
      <button
        aria-label={`${verb} ${conversation.title}`}
        className="s-chat-entry-act"
        data-testid={`${prefix}conversation-${verb.toLowerCase()}-${index}`}
        onClick={() => {
          send(
            verb === "Archive" ? "chatArchive" : "chatRestore",
            conversation.id
          );
        }}
        type="button"
      >
        <Icon name={verb === "Archive" ? "archive" : "restore"} size={14} />
      </button>
    </div>
  );
}

function ThreadEntry({
  prefix,
  kind,
  index,
  title,
  label,
  working,
  ready,
  selected,
  onPress,
}: {
  readonly prefix: string;
  readonly kind: "thread" | "repeat";
  readonly index: number;
  readonly title: string;
  readonly label: string;
  readonly working: boolean;
  readonly ready: boolean;
  readonly selected: boolean;
  readonly onPress: () => void;
}) {
  return (
    <button
      aria-pressed={selected}
      className="s-thread"
      data-testid={`${prefix}${kind}-${index}`}
      onClick={onPress}
      type="button"
    >
      <span className="t-body one-line">{title}</span>
      <span className="t-small ink-muted one-line s-grow">{label}</span>
      {working && (
        <Mark
          label="Imp at work"
          pulse
          testId={`${prefix}${kind}-working-${index}`}
        />
      )}
      {ready && (
        <Mark
          label="Ready for you"
          testId={`${prefix}${kind}-ready-${index}`}
          tone="ink"
        />
      )}
    </button>
  );
}

function Threads({ prefix }: { readonly prefix: string }) {
  const { chat, account, apps, place, showChat, showRoutine } = useShell();
  const { routines } = account;

  const working =
    chat.threads.filter((t) => t.state === "working").length +
    routines.filter((r) => r.running).length;

  const at = (id: string) => place.page === "chat" && id === chat.current;

  if (chat.threads.length + routines.length === 0) {
    return null;
  }

  return (
    <div className="s-sidebar-group" data-testid={`${prefix}threads`}>
      <h2 className="t-label s-sidebar-heading">
        {working > 0 ? `Threads (${working} working)` : "Threads"}
      </h2>
      {routines.map((r, i) => (
        <ThreadEntry
          index={i}
          key={r.id}
          kind="repeat"
          label={r.paused ? "Paused" : r.when}
          onPress={() => {
            showRoutine(r.id);
          }}
          prefix={prefix}
          ready={r.unread && !r.running}
          selected={at(r.id)}
          title={r.name}
          working={r.running}
        />
      ))}
      {chat.threads.map((t, i) => (
        <ThreadEntry
          index={i}
          key={t.id}
          kind="thread"
          label={apps.find((a) => a.id === t.app)?.name ?? t.app}
          onPress={() => {
            showChat(t.id);
          }}
          prefix={prefix}
          ready={t.state === "ready"}
          selected={at(t.id)}
          title={t.title}
          working={t.state === "working"}
        />
      ))}
    </div>
  );
}

function Fold({
  open,
  onToggle,
  label,
  testId,
}: {
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly label: string;
  readonly testId: string;
}) {
  return (
    <button
      aria-expanded={open}
      className="s-fold-button"
      data-testid={testId}
      onClick={onToggle}
      type="button"
    >
      <span aria-hidden="true" className="t-mono s-fold-sign">
        {open ? "−" : "+"}
      </span>
      <span className="t-label">{label}</span>
    </button>
  );
}

function Recent({ prefix }: { readonly prefix: string }) {
  const { chat } = useShell();
  const [olderOpen, setOlderOpen] = useState(false);
  const { conversations } = chat;

  if (conversations.length === 0) {
    return null;
  }

  return (
    <div className="s-sidebar-group">
      <h2 className="t-label s-sidebar-heading">Recent</h2>
      {conversations.slice(0, 3).map((c, i) => (
        <ChatEntry
          conversation={c}
          index={i}
          key={c.id}
          prefix={prefix}
          verb="Archive"
        />
      ))}
      {conversations.length > 3 && (
        <Fold
          label={
            olderOpen ? "Hide older" : `Older (${conversations.length - 3})`
          }
          onToggle={() => {
            setOlderOpen(!olderOpen);
          }}
          open={olderOpen}
          testId={`${prefix}conversations-older`}
        />
      )}
      {olderOpen &&
        conversations
          .slice(3)
          .map((c, i) => (
            <ChatEntry
              conversation={c}
              index={i + 3}
              key={c.id}
              prefix={prefix}
              verb="Archive"
            />
          ))}
    </div>
  );
}

function Archived({ prefix }: { readonly prefix: string }) {
  const { chat } = useShell();
  const [open, setOpen] = useState(false);

  if (chat.archived.length === 0) {
    return null;
  }

  return (
    <div className="s-archived" data-testid={`${prefix}archived`}>
      <Fold
        label={`Archived (${chat.archived.length})`}
        onToggle={() => {
          setOpen(!open);
        }}
        open={open}
        testId={`${prefix}conversations-archived`}
      />
      {open && (
        <div className="s-archived-list">
          {chat.archived.map((c, i) => (
            <ChatEntry
              conversation={c}
              index={i}
              key={c.id}
              prefix={`${prefix}archived-`}
              verb="Restore"
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** The sidebar's places and conversations; `children` are the apps on a wide window, between them. */
export function Sidebar({
  prefix,
  children,
}: {
  readonly prefix: string;
  readonly children?: ReactNode;
}) {
  const {
    chat,
    account,
    place,
    inCloud,
    directoryOn,
    keyboard,
    newChat,
    goHome,
    go,
  } = useShell();

  const atHome =
    place.page === "chat" &&
    chat.messages.length === 0 &&
    !chat.busy &&
    chat.routine === "";

  return (
    <div className="s-sidebar-body" data-testid={`${prefix}sidebar`}>
      <div className="s-sidebar-places">
        <button
          aria-keyshortcuts={prefix === "" ? "Meta+N" : undefined}
          className="s-place"
          data-testid={`${prefix}chat-new`}
          onClick={newChat}
          type="button"
        >
          <Icon name="compose" size={15} />
          <span className="t-body s-grow">New chat</span>
          {keyboard && (
            <span
              aria-hidden="true"
              className="t-key"
              data-testid={`${prefix}chat-new-keys`}
            >
              ⌘N
            </span>
          )}
        </button>
        <PlaceEntry
          id={`${prefix}home`}
          label="Home"
          onPress={goHome}
          selected={atHome}
          symbol="home"
        />
        {!inCloud && (
          <PlaceEntry
            count={account.tricks.length}
            id={`${prefix}tricks`}
            label="Tricks"
            onPress={() => {
              go("tricks");
            }}
            selected={place.page === "tricks"}
            symbol="sparkles"
          />
        )}
        {directoryOn && (
          <PlaceEntry
            id={`${prefix}directory`}
            label="App directory"
            onPress={() => {
              go("directory");
            }}
            selected={place.page === "directory"}
            symbol="layers"
          />
        )}
      </div>
      {children}
      <div className="s-sidebar-scroll">
        <Threads prefix={prefix} />
        <Recent prefix={prefix} />
      </div>
      <Archived prefix={prefix} />
    </div>
  );
}
