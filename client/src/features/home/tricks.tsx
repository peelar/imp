// Tricks: the browser tasks the imp keeps on its computer. One asked for starts a message, and the person adds what it
// asks for.
import { Icon } from "../../kit/icon.tsx";
import { numbered, SettingsPage } from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";

export function Tricks() {
  const { account, into } = useShell();
  const { tricks } = account;

  return (
    <div className="s-scroll" id="tricks-list">
      <div className="s-page">
        <SettingsPage
          intro="What your imp learned to do in a browser. It repeats a trick in seconds instead of clicking through the site again. Pick one to ask for it."
          testId="tricks"
        >
          <section className="s-stack">
            <div className="k-section-head">
              <h2 className="t-label ink-strong">Your tricks</h2>
              <span className="t-label">{numbered(tricks.length)}</span>
            </div>
            {tricks.length === 0 && (
              <p
                className="s-settings-empty t-body t-italic ink-muted"
                data-testid="tricks-empty"
              >
                None yet. When your imp does something in the browser you may
                ask for again, it keeps it here.
              </p>
            )}
            {tricks.map((trick, i) => (
              <button
                className="s-home-row"
                data-testid={`trick-${i}`}
                key={trick.name}
                onClick={() => {
                  into(`${trick.title}: `);
                }}
                type="button"
              >
                <span aria-hidden="true" className="s-symbol-box">
                  <Icon name="sparkles" size={18} />
                </span>
                <span className="s-stack s-gap-xxs s-grow">
                  <span className="t-heading" data-testid={`trick-title-${i}`}>
                    {trick.title}
                  </span>
                  <span className="t-body ink-muted one-line">
                    {trick.params.length === 0
                      ? trick.site
                      : `${trick.site} · asks for the ${trick.params.join(" and the ")}`}
                  </span>
                </span>
                <span aria-hidden="true" className="t-mono ink-muted">
                  →
                </span>
              </button>
            ))}
          </section>
        </SettingsPage>
      </div>
    </div>
  );
}
