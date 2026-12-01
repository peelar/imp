// The columns around the open page. On a wide window: the sidebar at the left (the wordmark, the imp's places, the
// apps, the conversations, and Settings at its foot, with the way to the Mac app on the web in Imp's cloud) and,
// beside every page but the chat's own, the chat at the right, tinted as the sidebar is: the same conversation, told
// what the person is looking at. On a narrow window: a tab bar along the bottom, and the sidebar as a drawer over
// everything. While Imp opens: its mark alone.
import { Icon } from "../kit/icon.tsx";
import { Headline } from "../kit/text.tsx";
import { AppTab, tabChord } from "../features/apps/apps.tsx";
import { Transcript } from "../features/chat/chat.tsx";
import { Composer } from "../features/chat/composer.tsx";
import { ScreenPreview } from "../features/computer/computer.tsx";
import { GetMacApp } from "../features/mac/get-mac-app.tsx";
import { MeetingEntry, meetingShown } from "../features/mac/meetings.tsx";
import { type Meeting, native } from "./native.ts";
import { Asked, usePreviewing } from "./page.tsx";
import { keysOf } from "./parts.tsx";
import { pageSymbol, pageTitle, useShell } from "./shell.ts";
import { Sidebar } from "./sidebar.tsx";

/** The mark alone, while the host has not said whether Imp is set up, so nothing flashes first. */
export function Splash() {
  return (
    <output
      aria-label="Opening Imp"
      className="s-splash rises"
      data-testid="opening"
    >
      <Icon name="imp" size={44} />
      <span aria-hidden="true" className="t-display">
        <span className="t-initial">I</span>mp
      </span>
    </output>
  );
}

/** A ready release of the Mac app: Restart puts it in place. */
export type Update = {
  readonly version: string;
  readonly restart: () => void;
  readonly busy: boolean;
};

function RestartButton({
  update,
  testId,
}: {
  readonly update: Update;
  readonly testId: string;
}) {
  return (
    <button
      aria-label={`Restart Imp to update to ${update.version}`}
      className="s-restart t-label"
      data-testid={testId}
      disabled={update.busy}
      onClick={() => {
        update.restart();
      }}
      type="button"
    >
      <Icon name="refresh" size={12} />
      {`Restart for ${update.version}`}
    </button>
  );
}

/** What the sidebar's foot and the drawer's add: Record a meeting, and a ready release. */
export type Extras = {
  readonly meeting: Meeting | undefined;
  readonly update: Update | undefined;
};

function SidebarApps() {
  const { apps, appTabs, tabApp, place, wide } = useShell();

  return (
    <div className="s-sidebar-apps">
      {appTabs.length > 0 && (
        <span className="t-label s-sidebar-heading">Apps</span>
      )}
      <div
        aria-label="Apps"
        aria-orientation="vertical"
        className="s-stack s-gap-xxs"
        data-testid="tabs"
        role="tablist"
      >
        {appTabs.map((name) => (
          <AppTab
            chord={tabChord(name, appTabs)}
            draft={apps.find((a) => a.id === name)?.draft ?? false}
            key={name}
            label={pageTitle(name, apps, wide)}
            name={name}
            selected={(name === "computer" ? place.page : tabApp) === name}
            side
            symbol={pageSymbol(name, apps)}
          />
        ))}
      </div>
    </div>
  );
}

export function SidebarColumn({ meeting, update }: Extras) {
  const { keys, inCloud, goHome, go } = useShell();

  return (
    <aside
      aria-label="Apps, threads, conversations and settings"
      className="s-sidebar"
    >
      <div className="s-column-bar">
        <button
          aria-label="Imp, home"
          className="s-wordmark"
          data-testid="home-logo"
          onClick={goHome}
          type="button"
        >
          <Icon name="imp" size={26} />
          <span aria-hidden="true" className="t-title">
            <span className="t-initial">I</span>mp
          </span>
        </button>
      </div>
      <Sidebar prefix="">
        <SidebarApps />
      </Sidebar>
      <div className="s-sidebar-foot">
        {meeting?.available && !meetingShown(meeting) && (
          <MeetingEntry prefix="" />
        )}
        {update && <RestartButton testId="update-restart" update={update} />}
        {inCloud && !native && <GetMacApp />}
        <button
          aria-keyshortcuts="Meta+,"
          className="s-place"
          data-testid="tab-settings"
          onClick={() => {
            go("settings");
          }}
          type="button"
        >
          <Icon name="settings" size={16} />
          <span className="t-body s-grow">Settings</span>
          {keys && (
            <span
              aria-hidden="true"
              className="t-key"
              data-testid="keys-Meta+,"
            >
              {keysOf("Meta+,")}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}

/** The chat beside the open page, on a wide window. */
export function ChatPanel() {
  const { chat, apps, tabApp, place, go } = useShell();
  const previewing = usePreviewing();

  const subject =
    place.page === "computer"
      ? "the computer"
      : (apps.find((a) => a.id === tabApp)?.name ?? "");

  const empty = chat.messages.length === 0 && !chat.busy;

  const beside =
    subject === ""
      ? "The conversation you have open, beside whatever page you are on."
      : "Your imp can read it, change it, and build on it while you watch.";

  return (
    <aside aria-label="Chat" className="s-chat-panel" data-testid="chat-panel">
      <div className="s-column-bar s-chat-panel-bar">
        <h2 className="t-label ink-strong">Chat</h2>
        {chat.busy && (
          <output
            aria-label="Imp at work"
            className="k-mark k-mark-6 k-mark-accent pulses"
            data-testid="side-busy"
          />
        )}
        <span className="s-grow" />
        <button
          aria-label="Open the full chat"
          className="k-icon-button"
          data-testid="chat-expand"
          onClick={() => {
            go("chat");
          }}
          type="button"
        >
          <Icon name="expand" size={15} />
        </button>
      </div>
      {empty ? (
        <div className="s-side-empty" data-testid="side-empty">
          <Headline level={3} size="page">
            {subject === "" ? "Ask your imp." : `Ask about ${subject}.`}
          </Headline>
          <p className="t-body t-italic ink-muted">
            {place.page === "computer"
              ? "Ask your imp to do something on it, and watch it work."
              : beside}
          </p>
        </div>
      ) : (
        <Transcript compact prefix="side-" />
      )}
      <Asked prefix="side-" />
      {previewing && <ScreenPreview compact />}
      <Composer
        beside={tabApp}
        compact
        placeholder={subject === "" ? "Ask your imp" : `Ask about ${subject}`}
        prefix="side-"
      />
    </aside>
  );
}

/** A narrow window's tabs along the bottom: the chat, the apps and the computer, and Settings. */
export function TabBar() {
  const { apps, appTabs, place, tabApp, wide } = useShell();
  const tabs = ["chat", ...appTabs, "settings"];

  return (
    <div
      aria-label="Apps"
      className="s-tab-bar"
      data-testid="tabs"
      role="tablist"
    >
      {tabs.map((name) => (
        <AppTab
          chord={name === "settings" ? "Meta+," : tabChord(name, appTabs)}
          key={name}
          label={pageTitle(name, apps, wide)}
          name={name}
          selected={
            (apps.some((a) => a.id === name) ? tabApp : place.page) === name
          }
          side={false}
          symbol={pageSymbol(name, apps)}
        />
      ))}
    </div>
  );
}

/** A narrow window's sidebar, over everything. */
export function Drawer({ meeting, update }: Extras) {
  const { setDrawer } = useShell();

  return (
    <div className="s-drawer" data-testid="drawer">
      <aside
        aria-label="Conversations, threads and tricks"
        className="s-drawer-panel rises"
      >
        <Sidebar prefix="drawer-" />
        {meeting?.available && !meetingShown(meeting) && (
          <div className="s-sidebar-foot">
            <MeetingEntry prefix="drawer-" />
          </div>
        )}
        {update && (
          <div className="s-sidebar-foot">
            <RestartButton testId="drawer-update-restart" update={update} />
          </div>
        )}
      </aside>
      <button
        aria-keyshortcuts="Escape"
        aria-label="Close"
        className="s-drawer-scrim"
        data-testid="drawer-close"
        onClick={() => {
          setDrawer(false);
        }}
        type="button"
      />
    </div>
  );
}
