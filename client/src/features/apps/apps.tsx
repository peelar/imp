// An installed app in the shell: its tab; its controls in its page's one bar, beside its title; its page around the
// app's own screen (AppFrame); the dialog that manages it; and connecting GitHub, which an app waiting for it offers.
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import {
  Callout,
  Confirm,
  Dialog,
  ErrorNote,
  Waiting,
} from "../../kit/layout.tsx";
import { AppFrame } from "./app-frame.tsx";
import { DataDraft } from "./data-draft.tsx";
import { native } from "../../app/native.ts";
import { DeviceCode, KeyBadge, keysOf } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { AppTile } from "../../app/types.ts";
import { runOn, send, useCall } from "../../app/use-call.ts";

/**
 * Connecting GitHub, until it is on: the button, then GitHub's code to enter on its sign-in page, and why the last try
 * failed. Settings shows it, and so do an app's page and the imp's request in the chat, in the same look.
 */
export function GithubSignIn({
  note,
  prefix,
}: {
  readonly note: string;
  readonly prefix: string;
}) {
  const { github } = useShell();
  const [connect, connecting] = useCall();

  return (
    <div className="s-stack s-gap-ms">
      {github.status === "waiting" && (
        <div className="s-stack s-gap-sm">
          <DeviceCode
            code={github.code}
            prefix={`${prefix}github-`}
            site="GitHub"
            url={github.url}
          />
          <div>
            <Button
              onPress={() => {
                send("connectionsCancel");
              }}
              testId={`${prefix}github-cancel`}
              variant="quiet"
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {github.status === "starting" && (
        <Waiting testId={`${prefix}github-starting`}>
          Asking GitHub for a code…
        </Waiting>
      )}
      {github.status !== "waiting" && github.status !== "starting" && (
        <div className="s-stack s-gap-ms s-start">
          {note !== "" && <p className="t-body ink-muted">{note}</p>}
          <Button
            disabled={connecting.pending}
            onPress={() => {
              runOn("connectionsConnect", connect("connectionsConnect"));
            }}
            testId={`${prefix}github-connect`}
            variant="primary"
          >
            Connect GitHub
          </Button>
        </div>
      )}
      {github.error !== "" && (
        <ErrorNote message={github.error} testId={`${prefix}github-error`} />
      )}
    </div>
  );
}

/**
 * The card above an app's screen: while the app waits for a key, GitHub's sign-in right there or a way to Settings,
 * which adds it; and while a preview shows, what that version reads from outside. Waiting is setup still to do.
 */
function AppCard({ app }: { readonly app: AppTile }) {
  const { go } = useShell();
  const preview = app.draft && app.reads !== "";
  const needs = !app.draft && app.needs !== "";

  if (!preview && !needs) {
    return null;
  }

  return (
    <div className="s-app-card">
      <Callout testId="app-card" tone="accent">
        {preview && (
          <div data-testid="preview-note">
            <p className="t-body" data-testid="preview-reads">
              {app.reads}
            </p>
          </div>
        )}
        {needs && app.needs === "github" && (
          <div data-testid="app-needs">
            <GithubSignIn
              note="This app reads GitHub as you: connect GitHub, and the app fills in. Your imp can work on it meanwhile."
              prefix="app-"
            />
          </div>
        )}
        {needs && app.needs !== "github" && (
          <div className="s-stack s-gap-sm s-start" data-testid="app-needs">
            <p className="t-body ink-muted">{`This app reads with your ${app.needs} key: add it, and the app fills in.`}</p>
            <Button
              onPress={() => {
                go("settings", "secrets");
              }}
              testId="app-needs-settings"
              variant="accent"
            >
              Add it in Settings <span aria-hidden="true">→</span>
            </Button>
          </div>
        )}
      </Callout>
    </div>
  );
}

/** An app's page, under the page's one bar (AppBar): its card, and its screen, which the app cannot draw over. */
export function AppPage({ app }: { readonly app: AppTile }) {
  return (
    <div className="s-app-page" id={`${app.id}-screen`}>
      <AppCard app={app} />
      <DataDraft app={app.id} />
      <AppFrame app={app.id} name={app.name} screen={app.screen} />
    </div>
  );
}

/** What is done with an app less often than using it: how its sync went, Sync now, and Uninstall, which asks first. */
function ManageApp({
  app,
  open,
  onClose,
}: {
  readonly app: AppTile;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const { go } = useShell();
  const [uninstall, uninstalling] = useCall();
  const [asking, setAsking] = useState(false);

  return (
    <>
      <Dialog
        label={`Manage ${app.name}`}
        onClose={onClose}
        open={open && !asking}
        testId="manage"
      >
        <div className="k-dialog-body">
          <h2 className="t-title">{`Manage ${app.name}`}</h2>
          <p className="t-body ink-muted">{app.description}</p>
        </div>
        {app.sync !== "" && app.needs === "" && (
          <div className="s-manage-sync">
            <span
              className={`t-small s-grow wrap-anywhere ${app.sync.startsWith("Sync failing") ? "ink-danger" : "ink-muted"}`}
              data-testid="sync-status"
            >
              {app.sync}
            </span>
            <Button
              disabled={app.sync === "Syncing…"}
              onPress={() => {
                send("appsSync", app.id);
              }}
              testId="sync-now"
              variant="quiet"
            >
              Sync now
            </Button>
          </div>
        )}
        {uninstalling.error !== "" && (
          <div className="s-manage-error">
            <ErrorNote message={uninstalling.error} testId="uninstall-error" />
          </div>
        )}
        <div className="k-dialog-foot s-between">
          <Button
            onPress={() => {
              setAsking(true);
            }}
            testId="uninstall"
            variant="quiet-danger"
          >
            Uninstall
          </Button>
          <Button
            onPress={onClose}
            testId={`manage-close-${app.id}`}
            variant="secondary"
          >
            Done
          </Button>
        </div>
      </Dialog>
      <Confirm
        label="Uninstall"
        message="Are you sure you want to delete the app and all its data?"
        onCancel={() => {
          setAsking(false);
        }}
        onConfirm={() => {
          const remove = async () => {
            const reply = await uninstall("appsUninstall", app.id);

            if (reply?.ok) {
              onClose();
              go("chat");
            }
          };

          runOn("appsUninstall", remove());
        }}
        open={open && asking}
        question={`Uninstall ${app.name}?`}
        testId="uninstall"
      />
    </>
  );
}

/** What undoing the last save does, by what it undoes. */
const UNDO = new Map([
  ["remove", "This removes the app and its data."],
  [
    "data",
    "The app goes back to its previous version, and its data to how it was before that save: changes since are lost.",
  ],
]);

const undoMessage = (undo: string) =>
  UNDO.get(undo) ??
  "The app goes back to its previous version. Its data stays.";

function AppBarDraft({
  app,
  keys,
}: {
  readonly app: AppTile;
  readonly keys: boolean;
}) {
  return (
    <>
      <button
        aria-label="Back to the saved version"
        className="k-icon-button k-boxed"
        data-testid="preview-discard"
        onClick={() => {
          send("appsDiscard", app.id);
        }}
        type="button"
      >
        <Icon name="back" size={15} />
      </button>
      <button
        aria-keyshortcuts="Meta+S"
        className="k-button k-button-primary s-bar-save"
        data-testid="preview-save"
        onClick={() => {
          send("appsSave", app.id);
        }}
        type="button"
      >
        Save
        {keys && <KeyBadge at="end" chord="Meta+S" />}
      </button>
    </>
  );
}

/**
 * An app's controls, in its page's one bar beside its title. While the app shows a preview, the bar says so and offers
 * Back, to the saved version (Discard), and Save (⌘S). Otherwise Back undoes the last save, while there is one, and a
 * wide window says how the app's sync went. Manage opens what is done less often.
 */
export function AppBar({ app }: { readonly app: AppTile }) {
  const { wide, keys } = useShell();
  const [dialog, setDialog] = useState<"" | "undo" | "manage">("");
  // How the app's sync went shows on a wide window, for a saved app that needs nothing from the person.
  const syncShown = wide && !app.draft && app.sync !== "" && app.needs === "";

  return (
    <div className="s-app-bar" data-testid="app-bar">
      {app.draft && (
        <span className="s-inline s-gap-sm" data-testid="preview-bar">
          <span aria-hidden="true" className="k-mark k-mark-6 k-mark-accent" />
          <span className="t-label ink-accent">Preview</span>
        </span>
      )}
      <span className="s-app-bar-sync">
        {syncShown && (
          <span
            className={`t-small one-line ${app.sync.startsWith("Sync failing") ? "ink-danger" : "ink-muted"}`}
            data-testid="sync-bar"
          >
            {app.sync}
          </span>
        )}
      </span>
      {app.draft && <AppBarDraft app={app} keys={keys} />}
      {!app.draft && app.undo !== "" && (
        <button
          aria-label={
            app.undo === "remove"
              ? "Undo the save: remove the app"
              : "Back to the version before the last save"
          }
          className="k-icon-button k-boxed"
          data-testid="undo-save"
          onClick={() => {
            setDialog("undo");
          }}
          type="button"
        >
          <Icon name="back" size={15} />
        </button>
      )}
      {native && (
        <button
          aria-label={`Open ${app.name} in a new window`}
          className="k-icon-button k-boxed"
          data-testid="app-popout"
          onClick={() => {
            native?.openWindow(`/${app.id}`);
          }}
          type="button"
        >
          <Icon name="open" size={14} />
        </button>
      )}
      <button
        aria-label={`Manage ${app.name}`}
        className="k-icon-button k-boxed"
        data-testid="app-manage"
        onClick={() => {
          setDialog("manage");
        }}
        type="button"
      >
        <Icon name="settings" size={15} />
      </button>
      <Confirm
        label="Undo"
        message={undoMessage(app.undo)}
        onCancel={() => {
          setDialog("");
        }}
        onConfirm={() => {
          send("appsUndo", app.id);
        }}
        open={dialog === "undo"}
        question="Undo the last save?"
        testId="undo"
      />
      <ManageApp
        app={app}
        onClose={() => {
          setDialog("");
        }}
        open={dialog === "manage"}
      />
    </div>
  );
}

/**
 * One tab. In the bar along a narrow window's bottom: its symbol over its name, and its keys while ⌘ is held. In the
 * sidebar of a wide window (`side`): a row in the look of the sidebar's places, with a mark while the app previews.
 */
export function AppTab({
  prefix = "",
  name,
  label,
  symbol,
  chord,
  selected,
  side,
  draft = false,
}: {
  readonly prefix?: string;
  readonly name: string;
  readonly label: string;
  readonly symbol: string;
  readonly chord: string;
  readonly selected: boolean;
  readonly side: boolean;
  readonly draft?: boolean;
}) {
  const { keys, go } = useShell();

  return (
    <button
      aria-keyshortcuts={chord || undefined}
      aria-label={label}
      aria-selected={selected}
      className={side ? "s-side-tab" : "s-bar-tab"}
      data-testid={`${prefix}tab-${name}`}
      onClick={() => {
        go(name);
      }}
      role="tab"
      type="button"
    >
      <Icon name={symbol} size={side ? 15 : 19} />
      <span
        aria-hidden="true"
        className={side ? "t-body one-line s-grow" : "t-label"}
      >
        {label}
      </span>
      {side && draft && (
        <span
          aria-hidden="true"
          className="k-mark k-mark-7 k-mark-accent"
          data-testid={`${prefix}tab-${name}-mark`}
        />
      )}
      {keys && chord !== "" && side && (
        <span
          aria-hidden="true"
          className="t-key"
          data-testid={`keys-${chord}`}
        >
          {keysOf(chord)}
        </span>
      )}
      {keys && chord !== "" && !side && <KeyBadge at="tab" chord={chord} />}
    </button>
  );
}

/** The chord that opens a tab: ⌘1 to ⌘9 for the apps and the computer in the bar's order. */
export const tabChord = (name: string, tabs: readonly string[]) => {
  const at = tabs.indexOf(name);

  return at !== -1 && at < 9 ? `Meta+${at + 1}` : "";
};
