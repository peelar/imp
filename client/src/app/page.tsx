// The open page, in the middle column: its one bar across the top (its title, an app's controls, whether the imp is at
// work) and what it shows under it. On a wide window every page's bar is as tall as the sidebar's and the chat's, so
// switching pages moves nothing, and the home page has none: its greeting is its title.
import { Headline } from "../kit/text.tsx";
import { Icon } from "../kit/icon.tsx";
import { AppBar, AppPage } from "../features/apps/apps.tsx";
import { Composer, Transcript } from "../features/chat/chat.tsx";
import {
  ComputerScreen,
  ScreenPreview,
} from "../features/computer/computer.tsx";
import { Directory } from "../features/apps/directory.tsx";
import { Home, today } from "../features/home/home.tsx";
import { useNow } from "./env.ts";
import { native } from "./native.ts";
import { KeyBadge } from "./parts.tsx";
import { RoutineBar } from "../features/home/routines.tsx";
import { SecretAsk } from "../features/settings/secret-ask.tsx";
import { Settings } from "../features/settings/settings.tsx";
import { pageTitle, useShell } from "./shell.ts";
import { Tricks } from "../features/home/tricks.tsx";

/** The home page: the chat with nothing said yet. */
const useAtHome = () => {
  const { chat, place } = useShell();

  return (
    place.page === "chat" &&
    chat.messages.length === 0 &&
    !chat.busy &&
    chat.routine === ""
  );
};

/** The square symbol buttons a narrow window's bar holds. */
function BarButton({
  label,
  symbol,
  chord,
  testId,
  expanded,
  onPress,
}: {
  readonly label: string;
  readonly symbol: string;
  readonly chord: string;
  readonly testId: string;
  readonly expanded?: boolean;
  readonly onPress: () => void;
}) {
  const { keys } = useShell();

  return (
    <button
      aria-expanded={expanded}
      aria-keyshortcuts={chord}
      aria-label={label}
      className="k-icon-button k-boxed s-bar-button"
      data-testid={testId}
      onClick={onPress}
      type="button"
    >
      <Icon name={symbol} size={15} />
      {keys && <KeyBadge at="end" chord={chord} />}
    </button>
  );
}

/** Whether the imp is at work: a pulsing mark and its words. */
function Busy({ testId }: { readonly testId: string }) {
  return (
    <span className="s-inline s-gap-sm" data-testid={testId}>
      <span
        aria-hidden="true"
        className="k-mark k-mark-6 k-mark-accent pulses"
      />
      <span className="t-label ink-strong">Imp at work</span>
    </span>
  );
}

function PageBar() {
  const { chat, apps, place, tabApp, wide, drawer, setDrawer, newChat } =
    useShell();

  const now = useNow();
  const app = apps.find((a) => a.id === tabApp);
  const working = place.page === "chat" && chat.busy;

  const title =
    place.page === "chat" && chat.routine !== ""
      ? chat.routine
      : pageTitle(place.page, apps, wide);

  return (
    <header className="s-page-bar">
      <div className="s-page-bar-inner">
        {!wide && ["chat", "tricks", "directory"].includes(place.page) && (
          <>
            <BarButton
              chord="Control+Meta+S"
              expanded={drawer}
              label="Conversations, threads and tricks"
              onPress={() => {
                setDrawer(!drawer);
              }}
              symbol="menu"
              testId="drawer-toggle"
            />
            <Icon name="imp" size={26} />
          </>
        )}
        <Headline size={wide ? "page" : "bar"}>{title}</Headline>
        {app ? <AppBar app={app} /> : <span className="s-grow" />}
        {working && <Busy testId="busy" />}
        {!working && !wide && !app && (
          <span className="t-label">{today(now)}</span>
        )}
        {!wide && (
          <BarButton
            chord="Meta+N"
            label="New chat"
            onPress={newChat}
            symbol="compose"
            testId={`new-chat-${place.page}`}
          />
        )}
      </div>
    </header>
  );
}

/** What the imp asked for in the open chat, where the person pastes it: the value goes to the vault, not the chat. */
export function Asked({ prefix }: { readonly prefix: string }) {
  const { account, chat } = useShell();

  const asked = account.secrets.requests.filter(
    (q) => q.conversation !== "" && q.conversation === chat.current
  );

  if (asked.length === 0) {
    return null;
  }

  return (
    <div className="s-row s-asked">
      <div className="s-column s-stack s-gap-sm">
        {asked.map((request, i) => (
          <SecretAsk
            index={i}
            key={request.id}
            prefix={prefix}
            request={request}
          />
        ))}
      </div>
    </div>
  );
}

/** The imp's computer is using its browser: its screen shows above the composer, wherever the Computer tab is not. */
export const usePreviewing = () => {
  const { chat, account, place, inCloud } = useShell();

  // The Computer tab shows the screen itself, and the Mac app on Imp's cloud opens it in a browser window instead.
  const elsewhere =
    place.page === "computer" || (inCloud && native !== undefined);

  return chat.browsing && account.computer.status === "ready" && !elsewhere;
};

function ChatPage() {
  const { chat, account } = useShell();
  const atHome = useAtHome();
  const previewing = usePreviewing();
  const routine = account.routines.find((r) => r.id === chat.current);

  return (
    <>
      {routine && <RoutineBar routine={routine} />}
      {atHome ? <Home /> : <Transcript compact={false} prefix="" />}
      <Asked prefix="" />
      {previewing && <ScreenPreview compact={false} />}
      <Composer
        beside=""
        compact={false}
        placeholder={
          chat.routine === "" ? "Ask your imp" : `Reply to ${chat.routine}`
        }
        prefix=""
      />
    </>
  );
}

function PageBody() {
  const { apps, place, inCloud, directoryOn } = useShell();
  const app = apps.find((a) => a.id === place.page);

  if (app) {
    return <AppPage app={app} key={app.id} />;
  }

  switch (place.page) {
    case "settings": {
      return <Settings />;
    }

    case "tricks": {
      return <Tricks />;
    }

    case "directory": {
      return directoryOn ? <Directory /> : null;
    }

    case "computer": {
      return <ComputerScreen framed={!(inCloud && native)} shown />;
    }

    default: {
      return <ChatPage />;
    }
  }
}

export function Page() {
  const { place, wide } = useShell();
  const atHome = useAtHome();

  return (
    <main className="s-page-column" data-testid={`page-${place.page}`}>
      {!(wide && atHome) && <PageBar />}
      <PageBody />
    </main>
  );
}
