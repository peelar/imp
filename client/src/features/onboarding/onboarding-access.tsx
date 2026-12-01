// The onboarding's steps before the wizard, in the Mac app: the address of the person's Imp when no host answers, and
// the sign-in Imp's cloud asks of this Mac. The wizard itself is in onboarding.tsx.
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { useEvery } from "../../app/env.ts";
import { native } from "../../app/native.ts";
import { DeviceCode, WizardButton, WizardTitle } from "../../app/parts.tsx";
import { runOn } from "../../app/use-call.ts";

/** The address of the person's Imp, in the Mac app, when none is saved yet or the saved one does not answer. */
export function HostConnect({
  saved,
  onConnect,
}: {
  readonly saved: string;
  readonly onConnect: (address: string) => void;
}) {
  const [draft, setDraft] = useState("");

  const connect = () => {
    const address = draft.trim();

    if (address) {
      onConnect(address.includes("://") ? address : `https://${address}`);
    }
  };

  return (
    <div className="s-stack s-gap-ms rises" data-testid="host-connect">
      <WizardTitle
        note={
          saved === ""
            ? "The address you were given."
            : `Nothing answered at ${saved}.`
        }
        title={
          saved === "" ? "Connect to your Imp" : "Your Imp isn't answering"
        }
      />
      <div className="k-field-row">
        <input
          aria-label="Host address"
          autoCapitalize="none"
          autoCorrect="off"
          className="k-field k-bare t-mono"
          data-testid="host-address"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              connect();
            }
          }}
          placeholder="imp.example.com"
          spellCheck={false}
          value={draft}
        />
        <Button
          disabled={draft.trim() === ""}
          onPress={connect}
          testId="host-connect-button"
          variant="primary"
        >
          Connect
        </Button>
      </div>
    </div>
  );
}

/**
 * Imp's cloud lets the Mac app in once the person allows it in the browser, signed in with Google: the Mac shows a
 * code, the cloud's page shows the same one to allow, and the Mac asks every five seconds whether it was (Better Auth
 * asks for that wait, cloud/src/auth.ts).
 */
export function CloudSignIn({ onIn }: { readonly onIn: () => void }) {
  const [code, setCode] = useState({ code: "", url: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Asks once whether the person allowed this Mac, and stops asking once they answered.
  const poll = async () => {
    const answer = await native?.cloudPoll();

    if (!answer) {
      return;
    }

    if (answer.status !== "waiting") {
      setCode({ code: "", url: "" });
      setError(answer.error);
    }

    if (answer.status === "in") {
      onIn();
    }
  };

  useEvery(code.code !== "", 5000, () => {
    runOn("cloudPoll", poll());
  });

  const start = async () => {
    setBusy(true);
    setError("");

    try {
      const asked = await native?.cloudSignIn();

      setCode({ code: asked?.code ?? "", url: asked?.url ?? "" });
      setError(asked?.error ?? "");
    } catch {
      setError("Imp's cloud couldn't be reached. Try again.");
    }

    setBusy(false);
  };

  return (
    <div className="s-stack s-gap-ms rises" data-testid="cloud-signin">
      <WizardTitle
        note="Allow this Mac in your browser, signed in with Google."
        title="Sign in to your Imp"
      />
      {error !== "" && (
        <p className="t-body ink-danger" data-testid="cloud-signin-error">
          {error}
        </p>
      )}
      {code.code === "" ? (
        <WizardButton
          disabled={busy}
          label="Sign in"
          onPress={() => {
            runOn("cloudSignIn", start());
          }}
          primary
          testId="cloud-signin-start"
        />
      ) : (
        <DeviceCode
          code={code.code}
          prefix="cloud-signin-"
          site="Imp"
          url={code.url}
        />
      )}
    </div>
  );
}
