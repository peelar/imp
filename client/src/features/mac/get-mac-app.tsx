// The web app's quiet way to the Mac app, at the sidebar's foot in Imp's cloud. The Mac app comes by one line in
// Terminal, as the cloud's landing page gives it (cloud/src/landing.ts): its releases aren't signed with an Apple
// Developer ID, so macOS refuses a copy a browser downloaded and opens one the installer fetched (docs/updates.md).
import { useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { Dialog } from "../../kit/layout.tsx";
import { hostOrigin } from "../../app/live.ts";
import { copyText } from "../../app/parts.tsx";

export function GetMacApp() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const command = `curl -fsSL ${hostOrigin()}/install-mac.sh | sh`;

  const close = () => {
    setOpen(false);
    setCopied(false);
  };

  return (
    <>
      <button
        className="s-place"
        data-testid="get-mac-app"
        onClick={() => {
          setOpen(true);
        }}
        type="button"
      >
        <Icon name="download" size={15} tone="muted" />
        <span className="t-small ink-muted s-grow">Get the Mac app</span>
      </button>
      <Dialog
        label="Get the Mac app"
        onClose={close}
        open={open}
        testId="get-mac-app-dialog"
        wide
      >
        <div className="k-dialog-body">
          <h2 className="t-title">Imp on your Mac</h2>
          <p className="t-body ink-muted">
            The same imp, in an app of its own: it records your meetings, takes
            dictation, and works in folders you share from your Mac. Open
            Terminal, paste this line and press Return. Imp goes into
            Applications and keeps itself up to date.
          </p>
          <div className="k-field-row">
            <span
              className="t-mono s-grow s-select-all wrap-anywhere"
              data-testid="get-mac-app-command"
            >
              {command}
            </span>
            <Button
              onPress={() => {
                copyText(command);
                setCopied(true);
              }}
              testId="get-mac-app-copy"
            >
              <Icon name={copied ? "check" : "copy"} size={13} />
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
        <div className="k-dialog-foot">
          <Button onPress={close} testId="get-mac-app-close">
            Done
          </Button>
        </div>
      </Dialog>
    </>
  );
}
