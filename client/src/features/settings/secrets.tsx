// Secrets: the owner's keys and logins in Settings, what the imp asked for, and the latest uses. The form that adds one
// is in secret-form.tsx, and the card in the chat where the person pastes what the imp asked for in secret-ask.tsx. A
// value goes straight to the vault, never into a conversation, and is never shown again once saved.
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { Confirm, ErrorNote, Section } from "../../kit/layout.tsx";
import {
  SettingsEmpty,
  SettingsError,
  SettingsFoot,
  SettingsPage,
  SettingsRow,
} from "../../app/parts.tsx";
import {
  EMPTY,
  type Form,
  formTitle,
  SecretForm,
  shownName,
} from "./secret-form.tsx";
import { useShell } from "../../app/shell.ts";
import type { Secret, SecretRequest } from "../../app/types.ts";
import { runOn, send, useCall } from "../../app/use-call.ts";

function SecretList({
  onReplace,
}: {
  readonly onReplace: (x: Secret) => void;
}) {
  const { account } = useShell();
  const { secrets } = account;
  const [remove, removing] = useCall();
  const [deleting, setDeleting] = useState<Secret>();

  return (
    <Section title="Keys and logins">
      {secrets.secrets.length === 0 && (
        <SettingsEmpty
          message={
            secrets.status === "starting"
              ? "Opening the vault…"
              : "No secrets yet."
          }
          testId="secrets-empty"
        />
      )}
      {secrets.secrets.map((x, i) => (
        <SettingsRow key={x.name} testId={`secret-${i}`}>
          <Icon name={x.kind === "login" ? "person" : "lock"} />
          <div className="s-stack s-gap-xxs s-grow">
            <span
              className="t-lead wrap-anywhere"
              data-testid={`secret-name-${i}`}
            >
              {shownName(x)}
            </span>
            <span
              className="t-mono ink-muted wrap-anywhere"
              data-testid={`secret-detail-${i}`}
            >
              {x.detail}
            </span>
            <span
              className="t-small ink-muted"
              data-testid={`secret-used-${i}`}
            >
              {x.lastUsed === ""
                ? `Added ${x.updated}, not used yet`
                : `Used ${x.lastUsed}`}
            </span>
          </div>
          <Button
            label={`Replace ${shownName(x)}`}
            onPress={() => {
              onReplace(x);
            }}
            testId={`secret-replace-${i}`}
            variant="quiet"
          >
            Replace
          </Button>
          <Button
            label={`Delete ${shownName(x)}`}
            onPress={() => {
              setDeleting(x);
            }}
            testId={`secret-delete-${i}`}
            variant="quiet-danger"
          >
            Delete
          </Button>
        </SettingsRow>
      ))}
      <SettingsError message={removing.error} testId="secret-delete-error" />
      <Confirm
        label="Delete"
        message="Your imp can no longer use it, and its value can't be brought back. Add it again to use it."
        onCancel={() => {
          setDeleting(undefined);
        }}
        onConfirm={() => {
          if (deleting) {
            runOn("secretsDelete", remove("secretsDelete", deleting.name));
          }
        }}
        open={deleting !== undefined}
        question={`Delete ${deleting ? shownName(deleting) : ""}?`}
        testId="secret-delete"
      />
    </Section>
  );
}

/** What the imp asked for and the person has not added yet: Add fills the form in for it. */
function SecretRequests({
  onAdd,
}: {
  readonly onAdd: (request: SecretRequest) => void;
}) {
  const { account } = useShell();
  const { secrets } = account;

  if (secrets.requests.length === 0) {
    return null;
  }

  return (
    <Section title="Asked for">
      {secrets.requests.map((q, k) => (
        <SettingsRow key={q.id} testId={`secret-request-${k}`}>
          <div className="s-stack s-gap-xxs s-grow">
            <span className="t-lead wrap-anywhere">{`Your imp asks for ${q.name}`}</span>
            <span className="t-small ink-muted wrap-anywhere">{q.why}</span>
            <span className="t-mono ink-muted wrap-anywhere">{q.detail}</span>
          </div>
          <Button
            onPress={() => {
              onAdd(q);
            }}
            testId={`secret-request-add-${k}`}
            variant="primary"
          >
            Add
          </Button>
          <button
            aria-label={`Dismiss the request for ${q.name}`}
            className="k-icon-button"
            data-testid={`secret-request-dismiss-${k}`}
            onClick={() => {
              send("secretsDismiss", q.id);
            }}
            type="button"
          >
            <Icon name="close" size={11} />
          </button>
        </SettingsRow>
      ))}
    </Section>
  );
}

/** The latest uses of the secrets: which, for what, and how it went. */
function SecretUses() {
  const { account } = useShell();
  const { secrets } = account;

  if (secrets.uses.length === 0) {
    return null;
  }

  return (
    <Section title="Recent use">
      {secrets.uses.map((u, j) => (
        <SettingsRow key={u.id} testId={`secret-use-${j}`}>
          <span className="t-small s-use-name">{u.secret}</span>
          <span className="t-mono ink-muted s-grow wrap-anywhere">
            {u.what}
          </span>
          <span className={`t-mono ${u.failed ? "ink-danger" : "ink-muted"}`}>
            {u.result}
          </span>
          <span className="t-small ink-muted">{u.when}</span>
        </SettingsRow>
      ))}
    </Section>
  );
}

/** The owner's secrets in Settings. */
export function SecretSettings() {
  const { account } = useShell();
  const { secrets } = account;
  const [form, setForm] = useState<Form>(EMPTY);

  const label =
    secrets.services.find((x) => x.id === form.service)?.label ?? "Other";

  const pick = (service: string) => {
    setForm({
      ...EMPTY,
      service,
      name: service === "other" || service === "login" ? "" : service,
    });
  };

  return (
    <SettingsPage
      intro="Keys and logins your imp uses without ever seeing them."
      testId="secrets"
    >
      {secrets.status === "failed" && (
        <ErrorNote message={secrets.error} testId="secrets-error" />
      )}
      <SecretRequests
        onAdd={(q) => {
          setForm({
            ...EMPTY,
            service: q.service,
            name: q.name,
            hosts: q.host,
            header: q.header,
            prefix: q.prefix,
            envName: q.envName,
            username: q.username,
          });
        }}
      />
      <SecretList
        onReplace={(x) => {
          setForm({
            ...EMPTY,
            service: x.service,
            name: x.name,
            hosts: x.site,
            username: x.username,
          });
        }}
      />
      <Section title={formTitle(form, secrets.secrets, label)}>
        {form.service === "" ? (
          <SettingsFoot>
            <div className="s-inline s-gap-sm s-wrap">
              {secrets.services.map((v) => (
                <Button
                  key={v.id}
                  onPress={() => {
                    pick(v.id);
                  }}
                  testId={`secret-add-${v.id}`}
                >
                  {v.label}
                </Button>
              ))}
              <Button
                onPress={() => {
                  pick("other");
                }}
                testId="secret-add-other"
              >
                Other
              </Button>
              <Button
                onPress={() => {
                  pick("login");
                }}
                testId="secret-add-login"
              >
                Login
              </Button>
            </div>
          </SettingsFoot>
        ) : (
          <SecretForm
            form={form}
            onDone={() => {
              setForm(EMPTY);
            }}
            set={setForm}
          />
        )}
      </Section>
      <SecretUses />
    </SettingsPage>
  );
}
