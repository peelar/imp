// The app directory: the apps there are to install, from the directory or from a GitHub link, and the installed ones
// to open. An app Imp ships the host installs at once; any other the imp brings in as a preview to try first.
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { numbered, SettingsPage } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import { runOn, useCall } from "../../app/use-call.ts";

type DirectoryApp = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly repo: string;
  readonly symbol: string;
  /** Imp ships it, so the host installs it itself, without the imp. */
  readonly shipped: boolean;
};

// Mock entries for now, except Todos, which this repository ships: the rest name repositories that do not exist yet.
const DIRECTORY: readonly DirectoryApp[] = [
  {
    id: "todos",
    name: "Todos",
    description: "A list of things to do. Your imp can read and change it.",
    repo: "https://github.com/peelar/imp/tree/main/client/apps/todos",
    symbol: "todos",
    shipped: true,
  },
  {
    id: "habits",
    name: "Habits",
    description: "A streak for each habit, ticked off once a day.",
    repo: "https://github.com/imp-apps/habits",
    symbol: "star",
    shipped: false,
  },
  {
    id: "reading",
    name: "Reading list",
    description:
      "Books and articles to read, with a note on each one you finish.",
    repo: "https://github.com/imp-apps/reading",
    symbol: "book",
    shipped: false,
  },
  {
    id: "runs",
    name: "Runs",
    description: "Distance and pace for every run, and how the month adds up.",
    repo: "https://github.com/marta/imp-runs",
    symbol: "chart",
    shipped: false,
  },
  {
    id: "places",
    name: "Places",
    description: "Places to go, each pinned with who told you about it.",
    repo: "https://github.com/imp-apps/places",
    symbol: "pin",
    shipped: false,
  },
  {
    id: "people",
    name: "People",
    description: "Who you met, where, and what to ask them next time.",
    repo: "https://github.com/kuba/imp-people",
    symbol: "people",
    shipped: false,
  },
  {
    id: "journal",
    name: "Journal",
    description: "A line a day. Your imp can write it for you from your chats.",
    repo: "https://github.com/imp-apps/journal",
    symbol: "pencil",
    shipped: false,
  },
];

/** A link to a GitHub repository as its path ("owner/app"), or "" for any other text. */
function repoPath(link: string) {
  if (link.includes(" ")) {
    return "";
  }

  if (link.startsWith("https://github.com/")) {
    return link.slice(19);
  }

  return link.startsWith("github.com/") ? link.slice(11) : "";
}

const repoLink = (link: string) =>
  repoPath(link).split("/").filter(Boolean).length >= 2
    ? `https://github.com/${repoPath(link)}`
    : "";

/** What the person asks for when they install an app from GitHub, in their own words. */
const installAsk = (repo: string) =>
  `Install the app from github.com/${repoPath(repo)} so I can try it.`;

/** One app in the directory: Open once it is installed, Install before. */
function DirectoryRow({
  entry,
  installed,
  busy,
  onInstall,
}: {
  readonly entry: (typeof DIRECTORY)[number];
  readonly installed: boolean;
  readonly busy: boolean;
  readonly onInstall: () => void;
}) {
  const { go } = useShell();

  return (
    <div className="s-settings-row" data-testid={`directory-${entry.id}`}>
      <span aria-hidden="true" className="s-symbol-box">
        <Icon name={entry.symbol} size={18} />
      </span>
      <div className="s-stack s-gap-xxs s-grow">
        <span className="t-heading" data-testid={`directory-name-${entry.id}`}>
          {entry.name}
        </span>
        <span className="t-body ink-muted">{entry.description}</span>
        <span className="t-mono ink-muted one-line">
          {repoPath(entry.repo)}
        </span>
      </div>
      {installed ? (
        <Button
          label={`Open ${entry.name}`}
          onPress={() => {
            go(entry.id);
          }}
          testId={`directory-open-${entry.id}`}
        >
          Open
        </Button>
      ) : (
        <Button
          disabled={busy}
          label={`Install ${entry.name}`}
          onPress={onInstall}
          testId={`directory-install-${entry.id}`}
          variant="accent"
        >
          Install
        </Button>
      )}
    </div>
  );
}

export function Directory() {
  const { apps, composer, go } = useShell();
  const [link, setLink] = useState("");
  const [add, adding] = useCall();
  const repo = repoLink(link.trim());
  const busy = composer.sending || adding.pending;

  const install = (target: string) => {
    go("chat");
    runOn("chatSend", composer.send("", installAsk(target)));
  };

  // An app Imp ships installs at once, and opens.
  const installShipped = async (id: string) => {
    const reply = await add("appsInstall", id);

    if (reply?.ok) {
      go(id);
    }
  };

  return (
    <div className="s-scroll" id="directory-list">
      <div className="s-page">
        <SettingsPage
          intro="Apps other people built for their imps. Pick one, or paste a link to one on GitHub: your imp brings it in as a preview, and you keep it if you like it."
          testId="directory"
        >
          <section className="s-stack s-gap-ms">
            <div className="k-section-head">
              <h2 className="t-label ink-strong">From a link</h2>
            </div>
            <div className="k-field-row">
              <input
                aria-label="Link to an app on GitHub"
                autoCapitalize="none"
                className="k-field k-bare t-mono"
                data-testid="directory-link"
                onChange={(event) => {
                  setLink(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) {
                    return;
                  }

                  if (event.key === "Enter" && repo && !busy) {
                    install(repo);
                    setLink("");
                  }
                }}
                placeholder="github.com/owner/app"
                spellCheck={false}
                value={link}
              />
              <Button
                disabled={repo === "" || busy}
                onPress={() => {
                  install(repo);
                  setLink("");
                }}
                testId="directory-link-install"
                variant="primary"
              >
                Install
              </Button>
            </div>
            {link.trim() !== "" && repo === "" && (
              <p
                className="t-small ink-danger"
                data-testid="directory-link-error"
              >
                That isn&apos;t a link to a GitHub repository. It looks like
                github.com/owner/app.
              </p>
            )}
          </section>
          <section className="s-stack">
            <div className="k-section-head">
              <h2 className="t-label ink-strong">In the directory</h2>
              <span className="t-label">{numbered(DIRECTORY.length)}</span>
            </div>
            {DIRECTORY.map((entry) => {
              const installed = apps.some((app) => app.id === entry.id);

              return (
                <DirectoryRow
                  busy={busy}
                  entry={entry}
                  onInstall={() => {
                    if (entry.shipped) {
                      runOn("appsInstall", installShipped(entry.id));
                    } else {
                      install(entry.repo);
                    }
                  }}
                  installed={installed}
                  key={entry.id}
                />
              );
            })}
          </section>
        </SettingsPage>
      </div>
    </div>
  );
}
