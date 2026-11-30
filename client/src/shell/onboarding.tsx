// The onboarding, a wizard with one question a screen: a model first, then a computer, then the first app. Before
// them, when no host answers, the address of the person's Imp (the Mac app), and when Imp's cloud refuses this Mac, its
// sign-in. Imp's cloud asks only for a model: it provides the computer.
import { useState } from "react";
import { Button } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { Art, Waiting } from "../kit/layout.tsx";
import { Headline } from "../kit/text.tsx";
import { ComputerWizard } from "./computer.tsx";
import { useEvery } from "./env.ts";
import { native } from "./native.ts";
import { DeviceCode, OpenButton, WizardButton, WizardFold, WizardTitle } from "./parts.tsx";
import type { Account } from "./types.ts";
import { useCall } from "./use-call.ts";

/** The address of the person's Imp, in the Mac app, when none is saved yet or the saved one does not answer. */
export function HostConnect({ saved, onConnect }: { readonly saved: string; readonly onConnect: (address: string) => void }) {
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
        note={saved === "" ? "The address you were given." : `Nothing answered at ${saved}.`}
        title={saved === "" ? "Connect to your Imp" : "Your Imp isn't answering"}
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
            if (event.key === "Enter") {
              connect();
            }
          }}
          placeholder="imp.example.com"
          spellCheck={false}
          value={draft}
        />
        <Button disabled={draft.trim() === ""} onPress={connect} testId="host-connect-button" variant="primary">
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

  useEvery(code.code !== "", 5000, () => {
    void native?.cloudPoll().then(({ status, error: why }) => {
      if (status !== "waiting") {
        setCode({ code: "", url: "" });
        setError(why);
      }

      if (status === "in") {
        onIn();
      }
    });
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
      <WizardTitle note="Allow this Mac in your browser, signed in with Google." title="Sign in to your Imp" />
      {error !== "" && (
        <p className="t-body ink-danger" data-testid="cloud-signin-error">
          {error}
        </p>
      )}
      {code.code === "" ? (
        <WizardButton disabled={busy} label="Sign in" onPress={() => void start()} primary testId="cloud-signin-start" />
      ) : (
        <DeviceCode code={code.code} prefix="cloud-signin-" site="Imp" url={code.url} />
      )}
    </div>
  );
}

/**
 * A ChatGPT sign-in under way: OpenAI's page to allow Imp at, then the address the browser lands on, pasted, for when
 * that page doesn't load because the browser is on another device than the host. The Mac app opens the page in a
 * sign-in window of its own, which brings that address back by itself.
 */
function ChatgptSignIn({ url }: { readonly url: string }) {
  const [address, setAddress] = useState("");
  const [finish, finishing] = useCall();
  const [sheet, setSheet] = useState({ busy: false, error: "" });

  const openSheet = async () => {
    if (!native) {
      return;
    }

    setSheet({ busy: true, error: "" });

    const landed = await native.chatgptSignIn(url);

    if (landed.address) {
      await finish("accountFinishSignIn", landed.address);
    } else if (landed.open) {
      native.openLink(url);
    }
    setSheet({ busy: false, error: "" });
  };

  const submit = () => {
    if (address.trim()) {
      void finish("accountFinishSignIn", address.trim());
      setAddress("");
    }
  };

  return (
    <div className="s-stack s-gap-ms" data-testid="signin-waiting">
      <OpenButton
        disabled={sheet.busy}
        label="Open ChatGPT"
        onPress={native ? () => void openSheet() : undefined}
        testId="signin-open"
        url={url}
      />
      <p className="t-body ink-muted">Allow Imp there. If the page it sends you to doesn&apos;t load, paste that page&apos;s address here.</p>
      <div className="k-field-row">
        <input
          aria-label="The address the browser landed on"
          autoCapitalize="none"
          className="k-field k-bare t-mono"
          data-testid="signin-address"
          onChange={(event) => {
            setAddress(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              submit();
            }
          }}
          placeholder="http://127.0.0.1:1455/auth/callback?…"
          spellCheck={false}
          value={address}
        />
        <Button disabled={finishing.pending || address.trim() === ""} onPress={submit} testId="signin-finish" variant="primary">
          Finish
        </Button>
      </div>
      {(finishing.error || sheet.error) !== "" && (
        <p className="t-body ink-danger" data-testid="signin-finish-error">
          {finishing.error || sheet.error}
        </p>
      )}
      <Waiting>Waiting for approval…</Waiting>
    </div>
  );
}

function KeyField({
  label,
  value,
  onChange,
  secret = false,
  placeholder,
  testId,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly secret?: boolean;
  readonly placeholder: string;
  readonly testId: string;
}) {
  return (
    <label className="k-labeled">
      <span className="t-label">{label}</span>
      <input
        aria-label={label}
        autoCapitalize="none"
        autoCorrect="off"
        className="k-field t-mono"
        data-testid={testId}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        placeholder={placeholder}
        spellCheck={false}
        type={secret ? "password" : "text"}
        value={value}
      />
    </label>
  );
}

/** The API key form: an OpenAI-compatible API's address, its key and the model. A key the host took is not kept here. */
function KeyForm({ onUsed }: { readonly onUsed: () => void }) {
  const [base, setBase] = useState("https://api.openai.com/v1");
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const [use, using] = useCall();
  const ready = base.trim() !== "" && key.trim() !== "" && model.trim() !== "";

  return (
    <div className="s-stack s-gap-ms" data-testid="key-form">
      <KeyField label="API address" onChange={setBase} placeholder="https://api.openai.com/v1" testId="key-base" value={base} />
      <KeyField label="API key" onChange={setKey} placeholder="sk-…" secret testId="key-value" value={key} />
      <KeyField label="Model" onChange={setModel} placeholder="gpt-5" testId="key-model" value={model} />
      {using.error !== "" && !using.pending && (
        <p className="t-body ink-danger" data-testid="key-error">
          {using.error}
        </p>
      )}
      <WizardButton
        disabled={using.pending || !ready}
        label={using.pending ? "Checking…" : "Connect"}
        onPress={() => {
          void use("accountUseKey", base, key, model).then((reply) => {
            if (reply?.ok) {
              setKey("");
              onUsed();
            }
          });
        }}
        primary
        testId="key-use"
      />
    </div>
  );
}

/** Step 1's two ways in are folds, and one is open at a time: opening ChatGPT's starts its sign-in. */
function ModelStep({ account, onDone }: { readonly account: Account; readonly onDone: () => void }) {
  const [keyForm, setKeyForm] = useState(false);
  const [run, state] = useCall();
  const signingIn = account.status === "starting" || account.status === "waiting";

  return (
    <div className="s-stack s-gap-ms rises">
      <Art name="workshop" wide />
      <WizardTitle note="Your imp thinks with it." title="Connect a model" />
      {account.status === "failed" && (
        <p className="t-body ink-danger" data-testid="signin-error">
          {account.error}
        </p>
      )}
      <WizardFold
        disabled={state.pending}
        label="Continue with ChatGPT"
        onPress={() => {
          if (signingIn) {
            void run("accountCancel");
          } else {
            setKeyForm(false);
            void run("accountSignIn");
          }
        }}
        open={signingIn}
        primary={!signingIn}
        testId="signin"
      >
        {account.status === "waiting" ? <ChatgptSignIn url={account.url} /> : <Waiting>Connecting…</Waiting>}
      </WizardFold>
      <WizardFold
        label="Use an API key"
        onPress={() => {
          if (!keyForm && signingIn) {
            void run("accountCancel");
          }
          setKeyForm(!keyForm);
        }}
        open={keyForm}
        testId="key-open"
      >
        <KeyForm
          onUsed={() => {
            setKeyForm(false);
            onDone();
          }}
        />
      </WizardFold>
      {account.status === "signedIn" && <WizardButton label="Keep the model you have" onPress={onDone} testId="onboarding-continue" />}
    </div>
  );
}

const FIRST_ASK =
  "Build me a GitHub app that shows only the pull requests waiting for my review, and the ones I opened that are waiting on a review.";

/**
 * The onboarding's last step: the first app. The person describes the GitHub app they want, and the imp builds it from
 * scratch while they watch; or they skip, and have Imp's GitHub app as it ships.
 */
function FirstAppWizard({ onBuild, onSkip }: { readonly onBuild: (ask: string) => Promise<boolean>; readonly onSkip: () => Promise<string> }) {
  const [ask, setAsk] = useState(FIRST_ASK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const act = async (step: () => Promise<string>) => {
    setBusy(true);
    setError(await step());
    setBusy(false);
  };

  return (
    <div className="s-stack s-gap-md rises" data-testid="first-app">
      <WizardTitle note="Say what you want to see. Your imp builds it while you watch." title="Build your first app" />
      <div className="s-first-app-row">
        <span aria-hidden="true" className="s-symbol-box">
          <Icon name="github" size={20} />
        </span>
        <div className="s-stack s-gap-xs s-grow">
          <span className="t-heading">GitHub</span>
          <span className="t-body ink-muted">
            Your imp builds a new app from scratch that reads GitHub as you and shows what you choose. Or skip, and use Imp&apos;s own.
          </span>
        </div>
      </div>
      <textarea
        aria-label="The app you want"
        className="k-field k-area t-lead"
        data-testid="first-app-ask"
        onChange={(event) => {
          setAsk(event.target.value);
        }}
        rows={4}
        value={ask}
      />
      {error !== "" && (
        <p className="t-body ink-danger" data-testid="first-app-error">
          {error}
        </p>
      )}
      <WizardButton
        disabled={busy || ask.trim() === ""}
        label={busy ? "Starting…" : "Build it"}
        onPress={() => void act(async () => ((await onBuild(ask.trim())) ? "" : "Your Imp didn't answer in time. Try again in a moment."))}
        primary
        testId="first-app-build"
      />
      <WizardButton disabled={busy} label="Skip, use Imp's GitHub app" onPress={() => void act(onSkip)} testId="first-app-skip" />
    </div>
  );
}

/** Where the onboarding stands, which the shell works out from the account. */
export type Step = "host" | "cloud" | "model" | "computer" | "first-app";

export function Onboarding({
  step,
  account,
  hostAddress,
  onHost,
  onCloudIn,
  onBuild,
  onSkip,
}: {
  readonly step: Step;
  readonly account: Account | undefined;
  readonly hostAddress: string;
  readonly onHost: (address: string) => void;
  readonly onCloudIn: () => void;
  readonly onBuild: (ask: string) => Promise<boolean>;
  readonly onSkip: () => Promise<string>;
}) {
  // A step the person went back to, though it is done: "model" or "computer"; "" for the step Imp is at.
  const [back, setBack] = useState("");
  const shown = back === "model" ? "model" : back === "computer" ? "computer" : step;
  const steps = account?.edition === "cloud" ? 1 : 3;
  const number = shown === "model" ? 1 : shown === "computer" ? 2 : 3;
  const asked = step === "host" || step === "cloud";

  return (
    <div className="s-scroll">
      <div className="s-onboarding" data-testid="onboarding">
        <div className="s-onboarding-head">
          <Icon name="imp" size={32} />
          <Headline size="page">Imp</Headline>
          <span className="s-grow" />
          {!asked && number > 1 && (
            <button
              aria-label="Back to the previous step"
              className="s-back t-label"
              data-testid="onboarding-back"
              onClick={() => {
                setBack(number === 3 ? "computer" : "model");
              }}
              type="button"
            >
              <Icon name="back" size={12} />
              Back
            </button>
          )}
          {!asked && steps > 1 && (
            <span className="t-label" data-testid="onboarding-step">{`${number} / ${steps}`}</span>
          )}
        </div>
        {step === "host" && <HostConnect onConnect={onHost} saved={hostAddress} />}
        {step === "cloud" && <CloudSignIn onIn={onCloudIn} />}
        {!asked && shown === "model" && account && <ModelStep account={account} onDone={() => setBack("")} />}
        {!asked && shown === "computer" && (
          <>
            <ComputerWizard onChosen={() => setBack("")} />
            {account && account.computer.status !== "none" && (
              <WizardButton label={`Keep ${account.computer.name}`} onPress={() => setBack("")} testId="onboarding-continue" />
            )}
          </>
        )}
        {!asked && shown === "first-app" && <FirstAppWizard onBuild={onBuild} onSkip={onSkip} />}
      </div>
    </div>
  );
}
