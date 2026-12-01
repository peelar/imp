// The home page: a chat with nothing said yet. On a wide window the day and the computer over an ink rule, the
// greeting, what to try and the apps as a ruled grid of tiles; on a narrow one a greeting, the apps as rows, and what to
// try. The composer stays at the foot, where the chat has it, so sending the first message moves nothing.
import { Icon } from "../../kit/icon.tsx";
import { Mark } from "../../kit/layout.tsx";
import { Headline } from "../../kit/text.tsx";
import { useNow } from "../../app/env.ts";
import { numbered } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import { runOn } from "../../app/use-call.ts";
import type { AppTile, Computer } from "../../app/types.ts";

/** How an app stands, in a few words, and in which tone; "" for an app with nothing to say. */
function standing(app: AppTile) {
  if (app.draft) {
    return { text: "Preview", tone: "accent" };
  }

  if (app.needs !== "") {
    const text =
      app.needs === "github" ? "Connect GitHub" : `Needs your ${app.needs} key`;

    return { text, tone: "accent" };
  }

  return {
    text: app.sync,
    tone: app.sync.startsWith("Sync failing") ? "danger" : "muted",
  };
}

/** The computer's mark: green while it is ready, orange while it starts, red when it failed. */
function computerMark(computer: Computer) {
  if (computer.status === "ready") {
    return "success";
  }

  return computer.status === "failed" ? "danger" : "warning";
}

function computerStanding(computer: Computer) {
  if (computer.status === "ready") {
    return "Ready";
  }

  return computer.status === "failed" ? "Not running" : "Starting";
}

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) {
    return "Good morning";
  }

  return hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
}

/** The day as the catalogue dates it, in the person's own time zone. */
const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
});

export const today = (now: number) => DAY.format(now);

/** What the home page says Imp does on Imp's cloud, with a computer or before one. */
function cloudIntro(computer: Computer) {
  return computer.status === "none"
    ? "Ask for anything. Your imp answers here and uses your apps."
    : "Ask for anything. Your imp uses your apps, works on a computer of its own, and builds new apps for you.";
}

/** Whether the imp builds apps: always on a host of its own, and in Imp's cloud on its computer. */
const buildsApps = (inCloud: boolean, computer: Computer) =>
  !inCloud || computer.status !== "none";

function HomeApp({
  testId,
  symbol,
  name,
  state,
  mark,
  detail,
  tile,
  offer = false,
  onPress,
}: {
  readonly testId: string;
  readonly symbol: string;
  readonly name: string;
  readonly state?: { readonly text: string; readonly tone: string };
  readonly mark?: {
    readonly tone: ReturnType<typeof computerMark>;
    readonly label: string;
  };
  readonly detail: string;
  readonly tile: boolean;
  readonly offer?: boolean;
  readonly onPress: () => void;
}) {
  const markView = mark && (
    <Mark
      label={mark.label}
      size={8}
      testId={`${testId}-mark`}
      tone={mark.tone}
    />
  );

  const stateView = state && state.text !== "" && (
    <span
      className={`t-label ink-${state.tone}`}
      data-testid={`${testId}-standing`}
    >
      {state.text}
    </span>
  );

  return tile ? (
    <button
      className={`s-home-tile${offer ? " s-offer" : ""}`}
      data-testid={testId}
      onClick={onPress}
      type="button"
    >
      <span className="s-home-tile-top">
        <Icon name={symbol} size={22} />
        {markView}
      </span>
      <span className="t-title">{name}</span>
      {stateView}
      <span className="t-small ink-muted s-clamp-3">{detail}</span>
    </button>
  ) : (
    <button
      className={`s-home-row${offer ? " s-offer" : ""}`}
      data-testid={testId}
      onClick={onPress}
      type="button"
    >
      <span aria-hidden="true" className="s-symbol-box">
        <Icon name={symbol} size={20} />
      </span>
      <span className="s-stack s-gap-xxs s-grow">
        <span className="s-home-row-name">
          <span className="t-heading">{name}</span>
          {stateView}
        </span>
        <span className="t-body ink-muted one-line">{detail}</span>
      </span>
      {markView}
    </button>
  );
}

/** The apps, the imp's computer as one of them, and the offer to build another where the imp builds apps. */
function HomeApps({
  tile,
  level,
}: {
  readonly tile: boolean;
  readonly level: 2 | 3;
}) {
  const { apps, account, inCloud, go, into } = useShell();
  const { computer } = account;
  const builds = buildsApps(inCloud, computer);
  const Heading = level === 2 ? "h2" : "h3";

  if (!builds && apps.length === 0 && computer.status === "none") {
    return null;
  }

  return (
    <section className="s-stack">
      <div className="k-section-head">
        <Heading className="t-label ink-strong">Your apps</Heading>
        <span className="t-label">
          {numbered(apps.length + (computer.status === "none" ? 0 : 1))}
        </span>
      </div>
      <div className={tile ? "s-home-grid" : "s-stack"}>
        {apps.map((app) => (
          <HomeApp
            detail={app.description}
            key={app.id}
            name={app.name}
            onPress={() => {
              go(app.id);
            }}
            state={standing(app)}
            symbol={app.symbol}
            testId={`app-${app.id}`}
            tile={tile}
          />
        ))}
        {computer.status !== "none" && (
          <HomeApp
            detail={`${computer.name}. Watch your imp work, or take over.`}
            mark={{
              tone: computerMark(computer),
              label: computerStanding(computer),
            }}
            name="Computer"
            onPress={() => {
              go("computer");
            }}
            symbol={computer.kind === "cloud" ? "cloud" : "computer"}
            testId="app-computer"
            tile={tile}
          />
        )}
        {builds && (
          <HomeApp
            detail="Describe it in a sentence. It stays here."
            name="Build a new app"
            offer
            onPress={() => {
              into("Build me an app that ");
            }}
            symbol="add"
            testId="app-new"
            tile={tile}
          />
        )}
      </div>
    </section>
  );
}

/** What to try: each sends itself to the imp. */
function Suggestions({ asks }: { readonly asks: readonly string[] }) {
  const { composer } = useShell();

  return (
    <div className="s-suggestions">
      {asks.map((ask) => (
        <button
          className="s-suggestion t-body"
          data-testid={`suggest-${ask.length}`}
          disabled={composer.sending}
          key={ask}
          onClick={() => {
            runOn("chatSend", composer.send("", ask));
          }}
          type="button"
        >
          {ask}
        </button>
      ))}
    </div>
  );
}

export function Home() {
  const { apps, account, inCloud, wide } = useShell();
  const now = useNow();
  const salutation = `${greeting(new Date(now).getHours())}.`;
  const { computer } = account;

  const asks = [
    ...(apps.some((app) => app.id === "todos")
      ? ["Add todo: Buy flowers", "What's on my todo list?"]
      : []),
    ...(buildsApps(inCloud, computer)
      ? ["Build me an app that tracks my runs"]
      : []),
  ];

  const intro = inCloud
    ? cloudIntro(computer)
    : "Ask for anything. Your imp uses your apps, works on a computer of its own, and builds new apps for you.";

  if (!wide) {
    return (
      <div className="s-scroll s-fade-foot" id="home-scroll">
        <div className="s-home-narrow" data-testid="home">
          <div className="s-stack s-gap-ms">
            <Headline level={2} size="section">
              {salutation}
            </Headline>
            <p className="t-lead ink-muted s-note-measure">{intro}</p>
          </div>
          <HomeApps level={3} tile={false} />
          {asks.length > 0 && (
            <div className="s-stack s-gap-sm">
              <span className="t-label">Try</span>
              <Suggestions asks={asks} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="s-scroll s-fade-foot" id="home-scroll">
      <div className="s-row s-home-wide">
        <div className="s-column s-stack s-gap-ms" data-testid="home">
          <div className="s-home-day">
            <span className="t-label s-grow">{today(now)}</span>
            {computer.status !== "none" && (
              <span className="s-inline s-gap-sm" data-testid="home-computer">
                <span
                  className={`k-mark k-mark-6 k-mark-${computerMark(computer)}`}
                />
                <span className="t-label">{computer.name}</span>
              </span>
            )}
          </div>
          <div className="s-stack s-gap-ms s-pad-top-lg">
            <Headline size="hero">{salutation}</Headline>
            <p className="t-lead ink-muted s-note-measure">{intro}</p>
          </div>
          <div className="s-stack s-gap-xxl s-pad-top-lg">
            {asks.length > 0 && <Suggestions asks={asks} />}
            <HomeApps level={2} tile />
          </div>
        </div>
      </div>
    </div>
  );
}
