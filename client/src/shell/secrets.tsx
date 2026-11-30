// Secrets: the owner's keys and logins in Settings, what the imp asked for, and the latest uses; and the card in the
// chat where the person pastes what the imp asked for. A value goes straight to the vault, never into a conversation,
// and is never shown again once saved.
import { useState } from "react";
import { Button } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { Confirm, ErrorNote, Section } from "../kit/layout.tsx";
import { GithubSignIn } from "./apps.tsx";
import { SettingsEmpty, SettingsError, SettingsFoot, SettingsPage, SettingsRow } from "./parts.tsx";
import { useShell } from "./shell.ts";
import type { Secret, SecretRequest } from "./types.ts";
import { send, useCall } from "./use-call.ts";

/** A secret as the person knows it: a known service's own name ("GitHub" for the key named github), else its name. */
const shownName = (x: Secret) => (x.name === x.service ? x.label : x.name);

type Form = {
  readonly service: string;
  readonly name: string;
  readonly value: string;
  readonly hosts: string;
  readonly header: string;
  readonly prefix: string;
  readonly envName: string;
  readonly username: string;
  readonly otp: string;
};

const EMPTY: Form = { service: "", name: "", value: "", hosts: "", header: "", prefix: "", envName: "", username: "", otp: "" };

function Field({
  label,
  value,
  onChange,
  onSubmit,
  placeholder,
  secret = false,
  mono = true,
  testId,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly placeholder: string;
  readonly secret?: boolean;
  readonly mono?: boolean;
  readonly testId: string;
}) {
  return (
    <input
      aria-label={label}
      autoCapitalize="none"
      className={`k-field ${mono ? "t-mono" : "t-body"}`}
      data-testid={testId}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && onSubmit) {
          onSubmit();
        }
      }}
      placeholder={placeholder}
      spellCheck={false}
      type={secret ? "password" : "text"}
      value={value}
    />
  );
}

/** The form that adds or replaces a key or a login. A login uses `hosts` for its site and `value` for its password. */
function SecretForm({ form, set, onDone }: { readonly form: Form; readonly set: (form: Form) => void; readonly onDone: () => void }) {
  const { account } = useShell();
  const { secrets } = account;
  const [save, saving] = useCall();
  const login = form.service === "login";
  const replacing = secrets.secrets.some((x) => x.name === form.name);
  const service = secrets.services.find((x) => x.id === form.service);
  const ready = login
    ? form.hosts.trim() !== "" && form.username.trim() !== "" && (form.value !== "" || replacing)
    : form.value.trim() !== "" && form.name.trim() !== "";
  const field = (key: keyof Form) => (value: string) => set({ ...form, [key]: value });

  const submit = () => {
    if (!ready || saving.pending) {
      return;
    }

    const sent = login
      ? save("secretsPutLogin", form.name.trim(), form.hosts, form.username, form.value, form.otp)
      : save("secretsPut", form.name.trim(), form.service, form.value.trim(), form.hosts, form.header, form.prefix, form.envName);

    void sent.then((reply) => {
      if (reply?.ok) {
        onDone();
      }
    });
  };

  return (
    <SettingsFoot testId="secret-form">
      {saving.error !== "" && !saving.pending && <ErrorNote message={saving.error} testId="secret-error" />}
      {form.service === "other" && !replacing && (
        <div className="s-stack s-gap-sm">
          <Field label="Name" mono={false} onChange={field("name")} placeholder="Name, such as weather" testId="secret-name" value={form.name} />
          <Field label="Hosts" onChange={field("hosts")} placeholder="Hosts, such as api.example.com" testId="secret-hosts" value={form.hosts} />
          <div className="s-inline s-gap-sm">
            <Field label="Header" onChange={field("header")} placeholder="Header, such as Authorization" testId="secret-header" value={form.header} />
            <Field label="Before the key" onChange={field("prefix")} placeholder="Before the key, such as Bearer" testId="secret-prefix" value={form.prefix} />
          </div>
          <Field label="Variable" onChange={field("envName")} placeholder="Variable, such as WEATHER_API_KEY" testId="secret-env" value={form.envName} />
        </div>
      )}
      {login && (
        <div className="s-stack s-gap-sm">
          <Field label="Site" onChange={field("hosts")} placeholder="Site, such as github.com" testId="secret-site" value={form.hosts} />
          <Field label="Username" mono={false} onChange={field("username")} placeholder="Username or email" testId="secret-username" value={form.username} />
          <Field
            label="Password"
            onChange={field("value")}
            onSubmit={submit}
            placeholder={replacing ? "Password: leave empty to keep it" : "Password"}
            secret
            testId="secret-value"
            value={form.value}
          />
          <Field
            label="One-time-code key"
            onChange={field("otp")}
            onSubmit={submit}
            placeholder={replacing ? "One-time-code key: leave empty to keep it" : "One-time-code key (optional)"}
            secret
            testId="secret-otp"
            value={form.otp}
          />
          <p className="t-small ink-muted">Typed only into this site. For one-time codes, paste the otpauth:// link or setup key.</p>
          <div>
            <Button disabled={!ready || saving.pending} onPress={submit} testId="secret-save" variant="primary">
              {saving.pending ? "Saving" : "Save"}
            </Button>
          </div>
        </div>
      )}
      {!login && (
        <>
          <p className="t-small ink-muted">
            {service ? `Goes on requests to ${service.hosts}. Your imp reads it as ${service.env}.` : "Sent in the Authorization header unless you name another."}
          </p>
          <div className="k-field-row">
            <input
              aria-label="Key"
              className="k-field k-bare t-mono"
              data-testid="secret-value"
              onChange={(event) => field("value")(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  submit();
                }
              }}
              placeholder="Paste the key"
              type="password"
              value={form.value}
            />
            <Button disabled={!ready || saving.pending} onPress={submit} testId="secret-save" variant="primary">
              {saving.pending ? "Saving" : "Save"}
            </Button>
          </div>
        </>
      )}
      <div>
        <Button onPress={() => set(EMPTY)} testId="secret-cancel" variant="quiet">
          Cancel
        </Button>
      </div>
    </SettingsFoot>
  );
}

function formTitle(form: Form, secrets: readonly Secret[], label: string) {
  const replacing = secrets.find((x) => x.name === form.name);

  if (form.service === "") {
    return "Add a secret";
  }

  if (replacing) {
    return `Replace ${shownName(replacing)}`;
  }

  if (form.service === "login") {
    return "Add a login";
  }

  return form.service === "other" ? "Add a key for another service" : `Add your ${label} key`;
}

function SecretList({ onReplace }: { readonly onReplace: (x: Secret) => void }) {
  const { account } = useShell();
  const { secrets } = account;
  const [remove, removing] = useCall();
  const [deleting, setDeleting] = useState<Secret>();

  return (
    <Section title="Keys and logins">
      {secrets.secrets.length === 0 && (
        <SettingsEmpty message={secrets.status === "starting" ? "Opening the vault…" : "No secrets yet."} testId="secrets-empty" />
      )}
      {secrets.secrets.map((x, i) => (
        <SettingsRow key={x.name} testId={`secret-${i}`}>
          <Icon name={x.kind === "login" ? "person" : "lock"} />
          <div className="s-stack s-gap-xxs s-grow">
            <span className="t-lead wrap-anywhere" data-testid={`secret-name-${i}`}>
              {shownName(x)}
            </span>
            <span className="t-mono ink-muted wrap-anywhere" data-testid={`secret-detail-${i}`}>
              {x.detail}
            </span>
            <span className="t-small ink-muted" data-testid={`secret-used-${i}`}>
              {x.lastUsed === "" ? `Added ${x.updated}, not used yet` : `Used ${x.lastUsed}`}
            </span>
          </div>
          <Button label={`Replace ${shownName(x)}`} onPress={() => onReplace(x)} testId={`secret-replace-${i}`} variant="quiet">
            Replace
          </Button>
          <Button label={`Delete ${shownName(x)}`} onPress={() => setDeleting(x)} testId={`secret-delete-${i}`} variant="quiet-danger">
            Delete
          </Button>
        </SettingsRow>
      ))}
      <SettingsError message={removing.error} testId="secret-delete-error" />
      <Confirm
        label="Delete"
        message="Your imp can no longer use it, and its value can't be brought back. Add it again to use it."
        onCancel={() => setDeleting(undefined)}
        onConfirm={() => {
          if (deleting) {
            void remove("secretsDelete", deleting.name);
          }
        }}
        open={deleting !== undefined}
        question={`Delete ${deleting ? shownName(deleting) : ""}?`}
        testId="secret-delete"
      />
    </Section>
  );
}

/** The owner's secrets in Settings. */
export function SecretSettings() {
  const { account } = useShell();
  const { secrets } = account;
  const [form, setForm] = useState<Form>(EMPTY);
  const label = secrets.services.find((x) => x.id === form.service)?.label ?? "Other";
  const pick = (service: string) => setForm({ ...EMPTY, service, name: service === "other" || service === "login" ? "" : service });

  return (
    <SettingsPage intro="Keys and logins your imp uses without ever seeing them." testId="secrets">
      {secrets.status === "failed" && <ErrorNote message={secrets.error} testId="secrets-error" />}
      {secrets.requests.length > 0 && (
        <Section title="Asked for">
          {secrets.requests.map((q, k) => (
            <SettingsRow key={q.id} testId={`secret-request-${k}`}>
              <div className="s-stack s-gap-xxs s-grow">
                <span className="t-lead wrap-anywhere">{`Your imp asks for ${q.name}`}</span>
                <span className="t-small ink-muted wrap-anywhere">{q.why}</span>
                <span className="t-mono ink-muted wrap-anywhere">{q.detail}</span>
              </div>
              <Button
                onPress={() =>
                  setForm({ ...EMPTY, service: q.service, name: q.name, hosts: q.host, header: q.header, prefix: q.prefix, envName: q.envName, username: q.username })
                }
                testId={`secret-request-add-${k}`}
                variant="primary"
              >
                Add
              </Button>
              <button
                aria-label={`Dismiss the request for ${q.name}`}
                className="k-icon-button"
                data-testid={`secret-request-dismiss-${k}`}
                onClick={() => send("secretsDismiss", q.id)}
                type="button"
              >
                <Icon name="close" size={11} />
              </button>
            </SettingsRow>
          ))}
        </Section>
      )}
      <SecretList onReplace={(x) => setForm({ ...EMPTY, service: x.service, name: x.name, hosts: x.site, username: x.username })} />
      <Section title={formTitle(form, secrets.secrets, label)}>
        {form.service === "" ? (
          <SettingsFoot>
            <div className="s-inline s-gap-sm s-wrap">
              {secrets.services.map((v) => (
                <Button key={v.id} onPress={() => pick(v.id)} testId={`secret-add-${v.id}`}>
                  {v.label}
                </Button>
              ))}
              <Button onPress={() => pick("other")} testId="secret-add-other">
                Other
              </Button>
              <Button onPress={() => pick("login")} testId="secret-add-login">
                Login
              </Button>
            </div>
          </SettingsFoot>
        ) : (
          <SecretForm form={form} onDone={() => setForm(EMPTY)} set={setForm} />
        )}
      </Section>
      {secrets.uses.length > 0 && (
        <Section title="Recent use">
          {secrets.uses.map((u, j) => (
            <SettingsRow key={u.id} testId={`secret-use-${j}`}>
              <span className="t-small s-use-name">{u.secret}</span>
              <span className="t-mono ink-muted wrap-anywhere s-grow">{u.what}</span>
              <span className={`t-mono ${u.failed ? "ink-danger" : "ink-muted"}`}>{u.result}</span>
              <span className="t-small ink-muted">{u.when}</span>
            </SettingsRow>
          ))}
        </Section>
      )}
    </SettingsPage>
  );
}

/**
 * A secret the imp asked for, in the chat: what it is for and where it goes, with the rest of the form filled in, so
 * the person only pastes the value. GitHub's key is the one Connect GitHub signs in for, so it offers that sign-in.
 */
export function SecretAsk({ request, prefix, index }: { readonly request: SecretRequest; readonly prefix: string; readonly index: number }) {
  const [value, setValue] = useState("");
  const [username, setUsername] = useState(request.username);
  const [otp, setOtp] = useState("");
  const [save, saving] = useCall();
  const login = request.service === "login";
  const connects = request.service === "github" && request.name === "github";
  const ready = value.trim() !== "" && (!login || username.trim() !== "");
  const id = `${prefix}secret-ask`;

  const submit = () => {
    if (!ready || saving.pending) {
      return;
    }

    if (login) {
      void save("secretsPutLogin", request.name, request.host, username, value, otp);
    } else {
      void save("secretsPut", request.name, request.service, value.trim(), request.host, request.header, request.prefix, request.envName);
    }
  };

  return (
    <div className="s-secret-ask" data-testid={`${id}-${index}`}>
      <div className="s-inline s-gap-sm s-top">
        <Icon name={login ? "person" : "lock"} />
        <div className="s-stack s-gap-xxs s-grow">
          <span className="t-lead wrap-anywhere">
            {login
              ? `Your imp asks for a login for ${request.host}`
              : connects
                ? "Your imp asks you to connect GitHub"
                : `Your imp asks for your ${request.label} key`}
          </span>
          <span className="t-small ink-muted wrap-anywhere">{request.why}</span>
          {!connects && (
            <span className="t-mono ink-muted wrap-anywhere" data-testid={`${id}-detail-${index}`}>
              {request.detail}
            </span>
          )}
        </div>
        <button
          aria-label={`Dismiss the request for ${request.name}`}
          className="k-icon-button"
          data-testid={`${id}-dismiss-${index}`}
          onClick={() => send("secretsDismiss", request.id)}
          type="button"
        >
          <Icon name="close" size={11} />
        </button>
      </div>
      {connects ? (
        <GithubSignIn note="" prefix={`${id}-${index}-`} />
      ) : (
        <>
          {saving.error !== "" && !saving.pending && <ErrorNote message={saving.error} testId={`${id}-error-${index}`} />}
          {login && (
            <div className="s-stack s-gap-sm">
              <Field label="Username" mono={false} onChange={setUsername} placeholder="Username or email" testId={`${id}-username-${index}`} value={username} />
              <Field
                label="One-time-code key"
                onChange={setOtp}
                onSubmit={submit}
                placeholder="One-time-code key (optional)"
                secret
                testId={`${id}-otp-${index}`}
                value={otp}
              />
            </div>
          )}
          <div className="k-field-row">
            <input
              aria-label={login ? "Password" : "Key"}
              className="k-field k-bare t-mono"
              data-testid={`${id}-value-${index}`}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  submit();
                }
              }}
              placeholder={login ? "Password" : "Paste the key"}
              type="password"
              value={value}
            />
            <Button disabled={!ready || saving.pending} onPress={submit} testId={`${id}-save-${index}`} variant="primary">
              {saving.pending ? "Saving" : "Save"}
            </Button>
          </div>
          <p className="t-small ink-muted">Saved straight to your vault. Your imp never sees it.</p>
        </>
      )}
    </div>
  );
}
