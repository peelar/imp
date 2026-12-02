// Settings: its sections one at a time, under tabs along a rule (General, Providers, Computer, Memory, Secrets,
// Connections, Assistants, Experimental; in Imp's cloud General, Providers, Memory and Secrets), and the small sections themselves. Secrets and
// Connections have files of their own.
import { useState } from "react";
import { Button, Segmented, Switch } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { Confirm, Section } from "../../kit/layout.tsx";
import { ComputerSettings } from "../computer/computer-settings.tsx";
import { ConnectionsSettings } from "./connections.tsx";
import { setScheme, useScheme } from "../../app/env.ts";
import { hostOrigin } from "../../app/live.ts";
import { ImpAccountSection } from "./imp-account.tsx";
import { MacSettings } from "../mac/mac.tsx";
import { native } from "../../app/native.ts";
import { useNotifications } from "../../app/notices.ts";
import {
  copyText,
  SettingsEmpty,
  SettingsFoot,
  SettingsPage,
  SettingsRow,
} from "../../app/parts.tsx";
import { SecretSettings } from "./secrets.tsx";
import { useShell } from "../../app/shell.ts";
import { runOn, send, useCall } from "../../app/use-call.ts";

const capitalized = (s: string) =>
  `${s.slice(0, 1).toUpperCase()}${s.slice(1)}`;

/** Whether this device tells the person what needs them, as a switch. Turning it on the first time asks the browser. */
function NotificationSettings() {
  const alerts = useNotifications();

  return (
    <Section testId="notifications" title="Notifications">
      <SettingsRow>
        <div className="s-stack s-gap-xxs s-grow">
          <span className="t-body">
            Routine findings, key requests and finished replies, while Imp is
            open here.
          </span>
          {!alerts.available && (
            <span
              className="t-small ink-muted"
              data-testid="notifications-unavailable"
            >
              This browser can&apos;t show notifications.
            </span>
          )}
          {alerts.available && alerts.state === "denied" && (
            <span
              className="t-small ink-muted"
              data-testid="notifications-denied"
            >
              Blocked for Imp. Allow them in your browser&apos;s settings for
              this site, or in System Settings for the app.
            </span>
          )}
        </div>
        {alerts.available && alerts.state !== "denied" && (
          <Switch
            checked={alerts.on}
            label="Notifications"
            onChange={(on) => {
              alerts.turn(on);
            }}
            testId="notifications-switch"
          />
        )}
      </SettingsRow>
    </Section>
  );
}

/** The account the imp thinks with: an API key's model and address, or the ChatGPT account, with Sign out. */
function AccountSection({
  busy,
  onSignOut,
}: {
  readonly busy: boolean;
  readonly onSignOut: () => void;
}) {
  const { account } = useShell();
  const onKey = account.kind === "apiKey";

  return (
    <Section title={onKey ? "API key" : "ChatGPT account"}>
      <SettingsRow>
        {onKey ? (
          <div className="s-stack s-gap-xxs s-grow">
            <span className="t-lead wrap-anywhere" data-testid="account-model">
              {account.model}
            </span>
            <span
              className="t-mono ink-muted wrap-anywhere"
              data-testid="account-base"
            >
              {account.baseUrl}
            </span>
          </div>
        ) : (
          <>
            <span aria-hidden="true" className="t-monogram s-monogram">
              {account.email === ""
                ? "?"
                : account.email.slice(0, 1).toUpperCase()}
            </span>
            <div className="s-stack s-gap-xxs s-grow s-start">
              <span
                className="t-lead wrap-anywhere"
                data-testid="account-email"
              >
                {account.email === "" ? "ChatGPT account" : account.email}
              </span>
              {account.plan !== "" && (
                <span className="t-label" data-testid="account-plan">
                  {capitalized(account.plan)}
                </span>
              )}
            </div>
          </>
        )}
        <Button
          disabled={busy}
          onPress={onSignOut}
          testId="signout"
          variant="quiet-danger"
        >
          Sign out
        </Button>
      </SettingsRow>
    </Section>
  );
}

/** How Imp looks and what it tells the person, under their Imp account in Imp's cloud. */
function GeneralSettings() {
  const { inCloud } = useShell();
  const scheme = useScheme();

  return (
    <SettingsPage
      intro={`${inCloud ? "Your Imp account, how" : "How"} Imp looks and what it tells you.`}
      testId="general"
    >
      {inCloud && <ImpAccountSection />}
      <Section title="Appearance">
        <div className="s-settings-pad">
          <Segmented
            label="Appearance"
            onChange={(value) => {
              if (value === "system" || value === "light" || value === "dark") {
                setScheme(value);
              }
            }}
            options={["system", "light", "dark"].map((value) => ({
              value,
              label: capitalized(value),
            }))}
            testId="scheme"
            value={scheme}
          />
        </div>
      </Section>
      <NotificationSettings />
    </SettingsPage>
  );
}

/** The account the imp thinks with, and Sign out, which asks first. */
function ProvidersSettings() {
  const { account } = useShell();
  const [asking, setAsking] = useState(false);
  const [signOut, signingOut] = useCall();
  const onKey = account.kind === "apiKey";

  return (
    <SettingsPage intro="The account your imp thinks with." testId="providers">
      <AccountSection
        busy={signingOut.pending}
        onSignOut={() => {
          setAsking(true);
        }}
      />
      <Confirm
        label="Sign out"
        message="Your imp stops until you sign in again. Your chats and apps stay."
        onCancel={() => {
          setAsking(false);
        }}
        onConfirm={() => {
          runOn("accountSignOut", signOut("accountSignOut"));
        }}
        open={asking}
        question={onKey ? "Remove the API key?" : "Sign out of ChatGPT?"}
        testId="signout"
      />
    </SettingsPage>
  );
}

/** Whom a memory is about, as a sentence names it. */
const about = (title: string) => (title === "You" ? "you" : title);

/** What the imp remembers: who it is, who its person is, and everything else it learned, each fact with Forget. */
function MemorySettings() {
  const { account } = useShell();
  const { memory } = account;

  const [forgetting, setForgetting] = useState<{
    readonly id: string;
    readonly title: string;
  }>();

  return (
    <SettingsPage
      intro="What your imp knows about you, itself and what it learned. Forget anything it shouldn't keep."
      testId="memory"
    >
      <Section title="Remembered">
        {memory.entries.length === 0 && (
          <SettingsEmpty
            message="Nothing remembered yet."
            testId="memory-empty"
          />
        )}
        {memory.entries.map((m, j) => (
          <SettingsRow key={m.id} testId={`memory-${j}`}>
            <div className="s-stack s-gap-xs s-grow">
              <div className="s-inline s-gap-sm s-baseline">
                <span
                  className="t-lead s-grow wrap-anywhere"
                  data-testid={`memory-title-${j}`}
                >
                  {m.title}
                </span>
                {m.kind !== "" && <span className="t-label">{m.kind}</span>}
                <Button
                  label={`Forget everything about ${about(m.title)}`}
                  onPress={() => {
                    setForgetting({ id: m.id, title: m.title });
                  }}
                  testId={`memory-forget-${j}`}
                  variant="quiet-danger"
                >
                  Forget
                </Button>
              </div>
              {m.facts.map((fact, i) => (
                <div className="s-inline s-gap-sm s-baseline" key={fact}>
                  <span aria-hidden="true" className="ink-faint">
                    —
                  </span>
                  <span
                    className="t-body s-grow wrap-anywhere"
                    data-testid={`memory-fact-${j}-${i}`}
                  >
                    {fact}
                  </span>
                  <button
                    aria-label={`Forget: ${fact}`}
                    className="k-icon-button s-small-icon s-danger-hover"
                    data-testid={`memory-forget-${j}-${i}`}
                    onClick={() => {
                      send("memoryForget", m.id, fact);
                    }}
                    type="button"
                  >
                    <Icon name="close" size={11} />
                  </button>
                </div>
              ))}
              {m.links.map((link) => (
                <span className="t-mono ink-muted s-indent" key={link}>
                  {link}
                </span>
              ))}
            </div>
          </SettingsRow>
        ))}
        {memory.name !== "" && (
          <SettingsFoot>
            <span className="t-small ink-muted">Kept in your Imp.</span>
            <span className="t-mono ink-muted wrap-anywhere">
              {memory.location}
            </span>
          </SettingsFoot>
        )}
      </Section>
      <Confirm
        label="Forget"
        message="Your imp loses every fact here. It may learn some of them again as you talk."
        onCancel={() => {
          setForgetting(undefined);
        }}
        onConfirm={() => {
          if (forgetting) {
            send("memoryForget", forgetting.id, "");
          }
        }}
        open={forgetting !== undefined}
        question={`Forget everything about ${about(forgetting?.title ?? "")}?`}
        testId="memory-forget"
      />
    </SettingsPage>
  );
}

/** Other assistants on the tailnet, such as Claude Code, using the apps the person shares with them over MCP. */
function AssistantsSettings() {
  const { account } = useShell();
  const url = `${hostOrigin()}/mcp`;

  return (
    <SettingsPage
      intro="Claude Code, Cursor and other assistants on your tailnet can use the apps you share here, over MCP. What an app tells them goes to their model."
      testId="assistants"
    >
      <Section title="Address">
        <div className="s-stack s-gap-sm s-settings-pad">
          <div className="k-field-row">
            <span
              className="t-mono s-grow s-select-all wrap-anywhere"
              data-testid="assistants-url"
            >
              {url}
            </span>
            <Button
              onPress={() => {
                copyText(url);
              }}
              testId="assistants-copy"
            >
              <Icon name="copy" size={13} />
              Copy
            </Button>
          </div>
          <span
            className="t-mono ink-muted s-select-all wrap-anywhere"
            data-testid="assistants-claude"
          >
            {`In Claude Code: claude mcp add --transport http imp ${url}`}
          </span>
        </div>
      </Section>
      <Section title="Shared apps">
        {account.assistants.length === 0 && (
          <SettingsEmpty message="No apps yet." testId="assistants-empty" />
        )}
        {account.assistants.map((app) => (
          <SettingsRow key={app.id}>
            <Icon name={app.symbol} />
            <span
              className="t-lead s-grow"
              data-testid={`assistants-app-${app.id}`}
            >
              {app.name}
            </span>
            <Switch
              checked={app.shared}
              label={`Share ${app.name}`}
              onChange={(on) => {
                send("assistantsShare", app.id, on);
              }}
              testId={`assistants-share-${app.id}`}
            />
          </SettingsRow>
        ))}
      </Section>
    </SettingsPage>
  );
}

/** The feature flags, each with a switch: a flag is decided as the host starts, so a change waits for a restart. */
function ExperimentalSettings() {
  const { account } = useShell();

  return (
    <SettingsPage
      intro="Features that reach some hosts before every host. Changes apply after Imp restarts."
      testId="experimental"
    >
      <Section title="Feature flags">
        {account.flags.length === 0 && (
          <SettingsEmpty
            message="No feature flags right now."
            testId="flags-empty"
          />
        )}
        {account.flags.map((flag, i) => (
          <SettingsRow key={flag.key}>
            <div className="s-stack s-gap-xxs s-grow">
              <span className="t-lead" data-testid={`flag-label-${i}`}>
                {flag.label}
              </span>
              <span className="t-small ink-muted">{flag.description}</span>
              {flag.next !== flag.on && (
                <span
                  className="t-label ink-accent s-pad-top-xs"
                  data-testid={`flag-pending-${i}`}
                >
                  {flag.next
                    ? "On after Imp restarts"
                    : "Off after Imp restarts"}
                </span>
              )}
            </div>
            <Switch
              checked={flag.next}
              label={flag.label}
              onChange={(on) => {
                send("flagsChoose", flag.key, on);
              }}
              testId={`flag-${flag.key}`}
            />
          </SettingsRow>
        ))}
      </Section>
    </SettingsPage>
  );
}

/** One section of Settings, by its name in the address; General for any other. */
function SettingsSection({ section }: { readonly section: string }) {
  switch (section) {
    case "providers": {
      return <ProvidersSettings />;
    }

    case "computer": {
      return <ComputerSettings />;
    }

    case "memory": {
      return <MemorySettings />;
    }

    case "secrets": {
      return <SecretSettings />;
    }

    case "connections": {
      return <ConnectionsSettings />;
    }

    case "mac": {
      return <MacSettings />;
    }

    case "assistants": {
      return <AssistantsSettings />;
    }

    case "experimental": {
      return <ExperimentalSettings />;
    }

    default: {
      return <GeneralSettings />;
    }
  }
}

/** Settings, open at one of its sections (the address's second part). */
export function Settings() {
  const { account, inCloud, place, go } = useShell();

  const sections = inCloud
    ? ["general", "providers", "memory", "secrets"]
    : [
        "general",
        "providers",
        "computer",
        "memory",
        "secrets",
        "connections",
        ...(native ? ["mac"] : []),
        "assistants",
        "experimental",
      ];

  const shown = sections.includes(place.section) ? place.section : "general";

  const facts = account.memory.entries.reduce(
    (n, m) => n + m.facts.length + m.links.length,
    0
  );

  const counts = new Map([
    ["memory", facts],
    ["secrets", account.secrets.secrets.length],
  ]);

  return (
    <div className="s-scroll" id="settings-list">
      <div className="s-page s-stack s-gap-lg">
        <fieldset
          aria-label="Settings sections"
          className="k-tabs s-settings-tabs"
          data-testid="settings-sections"
        >
          {sections.map((section) => (
            <button
              aria-pressed={shown === section}
              className="k-tab"
              data-testid={`settings-pane-${section}`}
              key={section}
              onClick={() => {
                go("settings", section === "general" ? "" : section);
              }}
              type="button"
            >
              <span className="t-label">
                {section === "mac" ? "Your Mac" : capitalized(section)}
              </span>
              {(counts.get(section) ?? 0) > 0 && (
                <span
                  className="t-label ink-muted"
                  data-testid={`settings-count-${section}`}
                >
                  {counts.get(section)}
                </span>
              )}
            </button>
          ))}
        </fieldset>
        <SettingsSection section={shown} />
      </div>
    </div>
  );
}
