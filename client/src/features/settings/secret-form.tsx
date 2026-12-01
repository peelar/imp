// The form in Settings → Secrets that adds or replaces a key or a login, and the field it and the chat's ask are built
// from. A value goes straight to the vault and is never shown again once saved.
import { Button } from "../../kit/controls.tsx";
import { ErrorNote } from "../../kit/layout.tsx";
import { SettingsFoot } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { Secret } from "../../app/types.ts";
import { runOn, useCall } from "../../app/use-call.ts";

/** A secret as the person knows it: a known service's own name ("GitHub" for the key named github), else its name. */
export const shownName = (x: Secret) =>
  x.name === x.service ? x.label : x.name;

export type Form = {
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

export const EMPTY: Form = {
  service: "",
  name: "",
  value: "",
  hosts: "",
  header: "",
  prefix: "",
  envName: "",
  username: "",
  otp: "",
};

export function Field({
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
        if (
          event.key === "Enter" &&
          !event.nativeEvent.isComposing &&
          onSubmit
        ) {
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

/** Sets one of the form's fields. */
type FieldSetter = (key: keyof Form) => (value: string) => void;

/** What a key for another service needs beside its value: its name, its hosts, its header and its variable. */
function OtherFields({
  form,
  field,
}: {
  readonly form: Form;
  readonly field: FieldSetter;
}) {
  return (
    <div className="s-stack s-gap-sm">
      <Field
        label="Name"
        mono={false}
        onChange={field("name")}
        placeholder="Name, such as weather"
        testId="secret-name"
        value={form.name}
      />
      <Field
        label="Hosts"
        onChange={field("hosts")}
        placeholder="Hosts, such as api.example.com"
        testId="secret-hosts"
        value={form.hosts}
      />
      <div className="s-inline s-gap-sm">
        <Field
          label="Header"
          onChange={field("header")}
          placeholder="Header, such as Authorization"
          testId="secret-header"
          value={form.header}
        />
        <Field
          label="Before the key"
          onChange={field("prefix")}
          placeholder="Before the key, such as Bearer"
          testId="secret-prefix"
          value={form.prefix}
        />
      </div>
      <Field
        label="Variable"
        onChange={field("envName")}
        placeholder="Variable, such as WEATHER_API_KEY"
        testId="secret-env"
        value={form.envName}
      />
    </div>
  );
}

/** A login's site, username, password and one-time-code key, and Save. */
function LoginFields({
  form,
  field,
  replacing,
  ready,
  saving,
  submit,
}: {
  readonly form: Form;
  readonly field: FieldSetter;
  readonly replacing: boolean;
  readonly ready: boolean;
  readonly saving: boolean;
  readonly submit: () => void;
}) {
  return (
    <div className="s-stack s-gap-sm">
      <Field
        label="Site"
        onChange={field("hosts")}
        placeholder="Site, such as github.com"
        testId="secret-site"
        value={form.hosts}
      />
      <Field
        label="Username"
        mono={false}
        onChange={field("username")}
        placeholder="Username or email"
        testId="secret-username"
        value={form.username}
      />
      <Field
        label="Password"
        onChange={field("value")}
        onSubmit={submit}
        placeholder={
          replacing ? "Password: leave empty to keep it" : "Password"
        }
        secret
        testId="secret-value"
        value={form.value}
      />
      <Field
        label="One-time-code key"
        onChange={field("otp")}
        onSubmit={submit}
        placeholder={
          replacing
            ? "One-time-code key: leave empty to keep it"
            : "One-time-code key (optional)"
        }
        secret
        testId="secret-otp"
        value={form.otp}
      />
      <p className="t-small ink-muted">
        Typed only into this site. For one-time codes, paste the otpauth:// link
        or setup key.
      </p>
      <div>
        <Button
          disabled={!ready || saving}
          onPress={submit}
          testId="secret-save"
          variant="primary"
        >
          {saving ? "Saving" : "Save"}
        </Button>
      </div>
    </div>
  );
}

/** The field the value is pasted in (a key or a password), never shown again, with Save beside it. */
export function ValueRow({
  label,
  placeholder,
  value,
  onChange,
  submit,
  ready,
  saving,
  testId,
  saveTestId,
}: {
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly submit: () => void;
  readonly ready: boolean;
  readonly saving: boolean;
  readonly testId: string;
  readonly saveTestId: string;
}) {
  return (
    <div className="k-field-row">
      <input
        aria-label={label}
        className="k-field k-bare t-mono"
        data-testid={testId}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            submit();
          }
        }}
        placeholder={placeholder}
        type="password"
        value={value}
      />
      <Button
        disabled={!ready || saving}
        onPress={submit}
        testId={saveTestId}
        variant="primary"
      >
        {saving ? "Saving" : "Save"}
      </Button>
    </div>
  );
}

/** Saves what the form holds to the vault: a login, or a key with where it goes. */
async function saveForm(
  save: (
    name: string,
    ...args: string[]
  ) => Promise<{ readonly ok: boolean } | undefined>,
  form: Form
) {
  return await (form.service === "login"
    ? save(
        "secretsPutLogin",
        form.name.trim(),
        form.hosts,
        form.username,
        form.value,
        form.otp
      )
    : save(
        "secretsPut",
        form.name.trim(),
        form.service,
        form.value.trim(),
        form.hosts,
        form.header,
        form.prefix,
        form.envName
      ));
}

/** The form that adds or replaces a key or a login. A login uses `hosts` for its site and `value` for its password. */
export function SecretForm({
  form,
  set,
  onDone,
}: {
  readonly form: Form;
  readonly set: (form: Form) => void;
  readonly onDone: () => void;
}) {
  const { account } = useShell();
  const { secrets } = account;
  const [save, saving] = useCall();
  const login = form.service === "login";
  const replacing = secrets.secrets.some((x) => x.name === form.name);
  const service = secrets.services.find((x) => x.id === form.service);

  // A login needs its site, its username and a password (kept when replacing); a key, its value and its name.
  const loginReady =
    form.hosts.trim() !== "" &&
    form.username.trim() !== "" &&
    (form.value !== "" || replacing);

  const keyReady = form.value.trim() !== "" && form.name.trim() !== "";
  const ready = login ? loginReady : keyReady;

  const field = (key: keyof Form) => (value: string) => {
    set({ ...form, [key]: value });
  };

  const submit = () => {
    if (!ready || saving.pending) {
      return;
    }

    const saved = async () => {
      if ((await saveForm(save, form))?.ok) {
        onDone();
      }
    };

    runOn(login ? "secretsPutLogin" : "secretsPut", saved());
  };

  return (
    <SettingsFoot testId="secret-form">
      {saving.error !== "" && !saving.pending && (
        <ErrorNote message={saving.error} testId="secret-error" />
      )}
      {form.service === "other" && !replacing && (
        <OtherFields field={field} form={form} />
      )}
      {login && (
        <LoginFields
          field={field}
          form={form}
          ready={ready}
          replacing={replacing}
          saving={saving.pending}
          submit={submit}
        />
      )}
      {!login && (
        <>
          <p className="t-small ink-muted">
            {service
              ? `Goes on requests to ${service.hosts}. Your imp reads it as ${service.env}.`
              : "Sent in the Authorization header unless you name another."}
          </p>
          <ValueRow
            label="Key"
            onChange={field("value")}
            placeholder="Paste the key"
            ready={ready}
            saveTestId="secret-save"
            saving={saving.pending}
            submit={submit}
            testId="secret-value"
            value={form.value}
          />
        </>
      )}
      <div>
        <Button
          onPress={() => {
            set(EMPTY);
          }}
          testId="secret-cancel"
          variant="quiet"
        >
          Cancel
        </Button>
      </div>
    </SettingsFoot>
  );
}

export function formTitle(
  form: Form,
  secrets: readonly Secret[],
  label: string
) {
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

  return form.service === "other"
    ? "Add a key for another service"
    : `Add your ${label} key`;
}
