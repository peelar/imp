// The card in the chat where the person pastes what the imp asked for: what it is for and where it goes, with the
// rest filled in. The value goes straight to the vault, never into the conversation.
import { useState } from "react";
import { Icon } from "../../kit/icon.tsx";
import { ErrorNote } from "../../kit/layout.tsx";
import { GithubSignIn } from "../apps/apps.tsx";
import { Field, ValueRow } from "./secret-form.tsx";
import { useShell } from "../../app/shell.ts";
import type { SecretRequest } from "../../app/types.ts";
import { runOn, send, useCall } from "../../app/use-call.ts";

/** What the imp asks for, in a line: a login for a site, GitHub connected, or a service's key. */
function askTitle(request: SecretRequest, connects: boolean) {
  if (request.service === "login") {
    return `Your imp asks for a login for ${request.host}`;
  }

  return connects
    ? "Your imp asks you to connect GitHub"
    : `Your imp asks for your ${request.label} key`;
}

/** The ask's head: what the imp asks for and why, where the value goes, and Dismiss. */
function AskHead({
  request,
  id,
  index,
}: {
  readonly request: SecretRequest;
  readonly id: string;
  readonly index: number;
}) {
  const { inCloud } = useShell();

  const connects =
    !inCloud && request.service === "github" && request.name === "github";

  return (
    <div className="s-inline s-gap-sm s-top">
      <Icon name={request.service === "login" ? "person" : "lock"} />
      <div className="s-stack s-gap-xxs s-grow">
        <span className="t-lead wrap-anywhere">
          {askTitle(request, connects)}
        </span>
        <span className="t-small ink-muted wrap-anywhere">{request.why}</span>
        {!connects && (
          <span
            className="t-mono ink-muted wrap-anywhere"
            data-testid={`${id}-detail-${index}`}
          >
            {request.detail}
          </span>
        )}
      </div>
      <button
        aria-label={`Dismiss the request for ${request.name}`}
        className="k-icon-button"
        data-testid={`${id}-dismiss-${index}`}
        onClick={() => {
          send("secretsDismiss", request.id);
        }}
        type="button"
      >
        <Icon name="close" size={11} />
      </button>
    </div>
  );
}

/** Where the person pastes what the imp asked for: a key, or a login's username, password and one-time-code key. */
function AskForm({
  request,
  id,
  index,
}: {
  readonly request: SecretRequest;
  readonly id: string;
  readonly index: number;
}) {
  const [value, setValue] = useState("");
  // The username the person typed; the one the imp asked with until they do.
  const [typed, setTyped] = useState<string>();
  const username = typed ?? request.username;
  const [otp, setOtp] = useState("");
  const [save, saving] = useCall();
  const login = request.service === "login";
  const ready = value.trim() !== "" && (!login || username.trim() !== "");

  const submit = () => {
    if (!ready || saving.pending) {
      return;
    }

    if (login) {
      runOn(
        "secretsPutLogin",
        save(
          "secretsPutLogin",
          request.name,
          request.host,
          username,
          value,
          otp
        )
      );
    } else {
      runOn(
        "secretsPut",
        save(
          "secretsPut",
          request.name,
          request.service,
          value.trim(),
          request.host,
          request.header,
          request.prefix,
          request.envName
        )
      );
    }
  };

  return (
    <>
      {saving.error !== "" && !saving.pending && (
        <ErrorNote message={saving.error} testId={`${id}-error-${index}`} />
      )}
      {login && (
        <div className="s-stack s-gap-sm">
          <Field
            label="Username"
            mono={false}
            onChange={setTyped}
            placeholder="Username or email"
            testId={`${id}-username-${index}`}
            value={username}
          />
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
      <ValueRow
        label={login ? "Password" : "Key"}
        onChange={setValue}
        placeholder={login ? "Password" : "Paste the key"}
        ready={ready}
        saveTestId={`${id}-save-${index}`}
        saving={saving.pending}
        submit={submit}
        testId={`${id}-value-${index}`}
        value={value}
      />
      <p className="t-small ink-muted">
        Saved straight to your vault. Your imp never sees it.
      </p>
    </>
  );
}

/**
 * A secret the imp asked for, in the chat: what it is for and where it goes, with the rest of the form filled in, so
 * the person only pastes the value. GitHub's key is the one Connect GitHub signs in for, so it offers that sign-in.
 */
export function SecretAsk({
  request,
  prefix,
  index,
}: {
  readonly request: SecretRequest;
  readonly prefix: string;
  readonly index: number;
}) {
  const { inCloud } = useShell();

  // Imp's cloud can't connect GitHub yet, so there the person pastes a GitHub token like any other key.
  const connects =
    !inCloud && request.service === "github" && request.name === "github";

  const id = `${prefix}secret-ask`;

  return (
    <div className="s-secret-ask" data-testid={`${id}-${index}`}>
      <AskHead id={id} index={index} request={request} />
      {connects ? (
        <GithubSignIn note="" prefix={`${id}-${index}-`} />
      ) : (
        <AskForm id={id} index={index} request={request} />
      )}
    </div>
  );
}
