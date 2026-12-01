// Settings' Imp account, in Imp's cloud: the email the person signed in to Imp with, and Log out, which ends that
// session on this browser or Mac. Sign out beside the ChatGPT account (settings.tsx) only lets go of the account the
// imp thinks with; this one leaves Imp.
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Confirm, ErrorNote, Section } from "../../kit/layout.tsx";
import { logOut } from "../../app/live.ts";
import { native } from "../../app/native.ts";
import { SettingsRow } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";

export function ImpAccountSection() {
  const { account } = useShell();
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const email = account.signedInAs;

  const leave = () => {
    setLeaving(true);
    setError("");
    logOut().catch((cause: unknown) => {
      setLeaving(false);
      setError(
        cause instanceof Error
          ? cause.message
          : "Imp couldn't log you out. Try again."
      );
    });
  };

  return (
    <Section testId="imp-account" title="Imp account">
      <SettingsRow>
        <span aria-hidden="true" className="t-monogram s-monogram">
          {email === "" ? "?" : email.slice(0, 1).toUpperCase()}
        </span>
        <div className="s-stack s-gap-xxs s-grow s-start">
          <span
            className="t-lead wrap-anywhere"
            data-testid="imp-account-email"
          >
            {email === "" ? "Signed in to Imp" : email}
          </span>
          <span className="t-label">Imp&apos;s cloud</span>
        </div>
        <Button
          disabled={leaving}
          onPress={() => {
            setAsking(true);
          }}
          testId="logout"
          variant="quiet-danger"
        >
          Log out
        </Button>
      </SettingsRow>
      {error !== "" && <ErrorNote message={error} testId="logout-error" />}
      <Confirm
        label="Log out"
        message={`Your imp, its chats and apps stay in Imp's cloud. Sign in again to come back${native ? " on this Mac" : ""}.`}
        onCancel={() => {
          setAsking(false);
        }}
        onConfirm={leave}
        open={asking}
        question="Log out of Imp?"
        testId="logout"
      />
    </Section>
  );
}
