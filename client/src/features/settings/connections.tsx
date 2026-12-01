// Settings' Connections: the accounts the host signs in to, and what each one turns on. GitHub first, by a device code.
// Then Backup: the host always keeps every version of the apps' code in a local git repository (host/src/backup/), and
// Copy to GitHub only adds a copy there, after the person confirms the repository it makes and who can see it. Then the
// MCP servers the imp uses for the person.
import { useState } from "react";
import { Button, ButtonLink, Segmented } from "../../kit/controls.tsx";
import { Confirm, Dialog, ErrorNote, Section } from "../../kit/layout.tsx";
import { GithubSignIn } from "../apps/apps.tsx";
import { hostOrigin } from "../../app/live.ts";
import {
  OpenButton,
  SettingsEmpty,
  SettingsError,
  SettingsFoot,
  SettingsPage,
  SettingsRow,
} from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { McpServer } from "../../app/types.ts";
import { runOn, useCall } from "../../app/use-call.ts";

function GithubSection() {
  const { github } = useShell();
  const [disconnect, disconnecting] = useCall();

  return (
    <Section title="GitHub">
      {github.status === "on" ? (
        <>
          <SettingsRow>
            <div className="s-stack s-gap-xxs s-grow s-start">
              <span className="t-lead wrap-anywhere" data-testid="github-login">
                {github.login === "" ? "Connected" : `@${github.login}`}
              </span>
              <span className="t-small ink-muted">
                Your apps, your imp and Backup reach GitHub as you.
              </span>
            </div>
            <Button
              disabled={disconnecting.pending}
              onPress={() => {
                runOn(
                  "connectionsDisconnect",
                  disconnect("connectionsDisconnect")
                );
              }}
              testId="github-disconnect"
              variant="quiet-danger"
            >
              Disconnect
            </Button>
          </SettingsRow>
          <SettingsError message={github.error} testId="github-error" />
        </>
      ) : (
        <div className="s-settings-pad">
          <GithubSignIn
            note="Sign in once, and your apps, your imp and Backup reach GitHub as you."
            prefix=""
          />
        </div>
      )}
    </Section>
  );
}

/** What Copy to GitHub asks first: the repository it makes, and who can see it, private unless they choose public. */
function BackupConfirm({
  open,
  onClose,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const { github } = useShell();
  const [visibility, setVisibility] = useState("private");
  const [turnOn] = useCall();
  const repo = github.login === "" ? "imp-apps" : `${github.login}/imp-apps`;

  const account =
    github.login === ""
      ? "your GitHub account"
      : `your GitHub account, @${github.login}`;

  return (
    <Dialog
      label="Create a repository on GitHub?"
      onClose={onClose}
      open={open}
      testId="backup-confirm"
      wide
    >
      <div className="k-dialog-body">
        <h2 className="t-title">Create a repository on GitHub?</h2>
        <p className="t-body ink-muted">
          {`Imp creates the repository imp-apps under ${account}, and copies every version of your apps' code there. If you already have one by that name, Imp uses it as it is.`}
        </p>
        <p
          className="t-mono ink-strong wrap-anywhere"
          data-testid="backup-confirm-repo"
        >
          {repo}
        </p>
      </div>
      <div className="k-dialog-body">
        <Segmented
          label="Who can see it"
          onChange={setVisibility}
          options={[
            { value: "private", label: "Private" },
            { value: "public", label: "Public" },
          ]}
          testId="backup-visibility"
          value={visibility}
        />
        <p className="t-small ink-muted" data-testid="backup-visibility-note">
          {visibility === "private"
            ? "Only you, and people you invite, can see it."
            : "Anyone on the internet can see your apps' code."}
        </p>
      </div>
      <div className="k-dialog-foot">
        <Button onPress={onClose} testId="backup-confirm-cancel">
          Cancel
        </Button>
        <Button
          onPress={() => {
            runOn("backupTurnOn", turnOn("backupTurnOn", visibility));
            onClose();
          }}
          testId="backup-confirm-create"
          variant="ink"
        >
          {visibility === "private"
            ? "Create private repository"
            : "Create public repository"}
        </Button>
      </div>
    </Dialog>
  );
}

function BackupSection() {
  const { account, github } = useShell();
  const { backup } = account;
  const [turnOff, turningOff] = useCall();
  const [asking, setAsking] = useState(false);
  // Backup could copy to GitHub, once GitHub is connected.
  const idle = backup.status !== "on" && backup.status !== "starting";
  const needsGithub = idle && backup.git && github.status !== "on";

  return (
    <Section
      aside={`${backup.versions} ${backup.versions === 1 ? "version" : "versions"} kept`}
      asideTestId="backup-versions"
      note={
        backup.git
          ? "Imp always keeps every version of your apps' code. You can also keep a copy on GitHub."
          : "Needs git on the computer Imp runs on. Install it, then restart Imp."
      }
      testId="backup"
      title="Backup"
    >
      {backup.status === "on" && (
        <SettingsRow>
          <div className="s-stack s-gap-xxs s-grow s-start">
            <span className="t-lead">Copied to GitHub</span>
            <span
              className="t-mono ink-muted wrap-anywhere"
              data-testid="backup-repo"
            >
              {backup.repo}
            </span>
            <span className="s-inline s-gap-sm">
              <span
                className={`k-mark k-mark-6 k-mark-${backup.synced ? "success" : "faint"}`}
              />
              <span className="t-label" data-testid="backup-state">
                {backup.synced ? "Up to date" : "Not copied yet"}
              </span>
            </span>
          </div>
          <ButtonLink
            href={`https://github.com/${backup.repo}`}
            testId="backup-open-repo"
          >
            Open <span aria-hidden="true">↗</span>
          </ButtonLink>
          <Button
            disabled={turningOff.pending}
            onPress={() => {
              runOn("backupTurnOff", turnOff("backupTurnOff"));
            }}
            testId="backup-turn-off"
            variant="quiet-danger"
          >
            Stop copying
          </Button>
        </SettingsRow>
      )}
      {backup.status === "starting" && (
        <SettingsEmpty
          message="Finding your imp-apps repository on GitHub…"
          testId="backup-starting"
        />
      )}
      {needsGithub && (
        <SettingsEmpty
          message="Connect GitHub above to copy your apps' code there."
          testId="backup-needs-github"
        />
      )}
      {backup.status === "off" && (
        <SettingsFoot>
          <div>
            <Button
              disabled={!backup.git || github.status !== "on"}
              onPress={() => {
                setAsking(true);
              }}
              testId="backup-turn-on"
            >
              Copy to GitHub
            </Button>
          </div>
        </SettingsFoot>
      )}
      <SettingsError message={backup.error} testId="backup-error" />
      <BackupConfirm
        onClose={() => {
          setAsking(false);
        }}
        open={asking}
      />
    </Section>
  );
}

/** How a server stands, in words: connected and with how many tools, asking, waiting on the person, or signed out. */
function serverStatus(server: McpServer) {
  if (server.status === "on" && server.tools < 0) {
    return "Connected";
  }

  if (server.status === "on") {
    return `Connected · ${server.tools} ${server.tools === 1 ? "tool" : "tools"}`;
  }

  return SERVER_STATUS.get(server.status) ?? "Not signed in";
}

const SERVER_STATUS = new Map([
  ["starting", "Asking the server…"],
  ["waiting", "Waiting for you to sign in…"],
]);

function ServerRow({
  server,
  index,
  onRemove,
}: {
  readonly server: McpServer;
  readonly index: number;
  readonly onRemove: () => void;
}) {
  const [act] = useCall({ queue: true });

  const status = serverStatus(server);

  return (
    <div
      className="s-stack s-gap-sm s-server"
      data-testid={`mcp-server-${index}`}
    >
      <div className="s-inline s-gap-ms">
        <div className="s-stack s-gap-xxs s-grow">
          <span
            className="t-lead wrap-anywhere"
            data-testid={`mcp-name-${index}`}
          >
            {server.name}
          </span>
          <span className="t-mono ink-muted wrap-anywhere">{server.url}</span>
          <span className="t-label" data-testid={`mcp-status-${index}`}>
            {status}
          </span>
        </div>
        {(server.status === "off" || server.status === "on") && (
          <Button
            onPress={() => {
              runOn(
                "connectionsSignInServer",
                act("connectionsSignInServer", server.id, hostOrigin())
              );
            }}
            testId={`mcp-sign-in-${index}`}
            variant={server.status === "off" ? "secondary" : "quiet"}
          >
            {server.status === "off" ? "Sign in" : "Sign in again"}
          </Button>
        )}
        <Button
          onPress={onRemove}
          testId={`mcp-remove-${index}`}
          variant="quiet-danger"
        >
          Remove
        </Button>
      </div>
      {server.status === "waiting" && (
        <div className="s-inline s-gap-sm">
          <OpenButton
            label={`Open ${server.name}'s sign-in`}
            testId={`mcp-open-${index}`}
            url={server.signInUrl}
          />
          <Button
            onPress={() => {
              runOn(
                "connectionsCancelServer",
                act("connectionsCancelServer", server.id)
              );
            }}
            testId={`mcp-cancel-${index}`}
            variant="quiet"
          >
            Cancel
          </Button>
        </div>
      )}
      {server.error !== "" && (
        <ErrorNote message={server.error} testId={`mcp-error-${index}`} />
      )}
    </div>
  );
}

/** The form that adds an MCP server: its name, its address, and a key if it takes one instead of a sign-in. */
function McpForm() {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [add, adding] = useCall();
  const ready = name.trim() !== "" && url.trim() !== "";

  const submit = () => {
    if (ready && !adding.pending) {
      const added = async () => {
        const reply = await add(
          "connectionsAddServer",
          name.trim(),
          url.trim(),
          key.trim()
        );

        if (reply?.ok) {
          setName("");
          setUrl("");
          setKey("");
        }
      };

      runOn("connectionsAddServer", added());
    }
  };

  return (
    <SettingsFoot testId="mcp-form">
      <h3 className="t-label ink-strong">Add an MCP server</h3>
      <input
        aria-label="Name"
        className="k-field t-body"
        data-testid="mcp-form-name"
        onChange={(event) => {
          setName(event.target.value);
        }}
        placeholder="Name, such as Linear"
        value={name}
      />
      <input
        aria-label="Address"
        autoCapitalize="none"
        className="k-field t-mono"
        data-testid="mcp-form-url"
        onChange={(event) => {
          setUrl(event.target.value);
        }}
        placeholder="Address, such as https://mcp.linear.app/mcp"
        spellCheck={false}
        value={url}
      />
      <input
        aria-label="Key"
        className="k-field t-mono"
        data-testid="mcp-form-key"
        onChange={(event) => {
          setKey(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            submit();
          }
        }}
        placeholder="Key, if the server takes one instead of a sign-in"
        type="password"
        value={key}
      />
      {adding.error !== "" && (
        <ErrorNote message={adding.error} testId="mcp-form-error" />
      )}
      <div>
        <Button
          disabled={!ready || adding.pending}
          onPress={submit}
          testId="mcp-form-add"
          variant="primary"
        >
          Add server
        </Button>
      </div>
    </SettingsFoot>
  );
}

/** The MCP servers the owner added: the imp finds and runs their tools, and asks before it changes anything in one. */
function McpServers() {
  const { account } = useShell();
  const [remove, removing] = useCall();
  const [removingId, setRemovingId] = useState("");

  return (
    <Section
      note="Your imp can use a service's MCP server for you, and asks before it changes anything there."
      testId="mcp-servers"
      title="MCP servers"
    >
      {account.mcpServers.length === 0 && (
        <SettingsEmpty message="No MCP servers yet." testId="mcp-empty" />
      )}
      {account.mcpServers.map((server, i) => (
        <ServerRow
          index={i}
          key={server.id}
          onRemove={() => {
            setRemovingId(server.id);
          }}
          server={server}
        />
      ))}
      <SettingsError message={removing.error} testId="mcp-remove-error" />
      <Confirm
        label="Remove"
        message="Your imp can no longer use it, and Imp forgets its sign-in. Your account there is untouched."
        onCancel={() => {
          setRemovingId("");
        }}
        onConfirm={() => {
          runOn(
            "connectionsRemoveServer",
            remove("connectionsRemoveServer", removingId)
          );
        }}
        open={removingId !== ""}
        question="Remove this server?"
        testId="mcp-remove"
      />
      <McpForm />
    </Section>
  );
}

export function ConnectionsSettings() {
  return (
    <SettingsPage
      intro="The accounts and services your imp reaches for you, and where your apps' code is kept."
      testId="connections-page"
    >
      <div className="s-stack s-gap-xl" data-testid="connections">
        <GithubSection />
        <BackupSection />
      </div>
      <McpServers />
    </SettingsPage>
  );
}
