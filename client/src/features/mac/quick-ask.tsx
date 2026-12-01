// Floating Quick-Ask launcher (`/quick-ask`, summoned globally via ⌥Space): ask your imp from anywhere on your Mac,
// or filter and jump straight to any installed app, Settings, or a new chat. Uses the same Catalogue tokens and kit
// controls as the main shell.
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../kit/icon.tsx";
import { nothingToUndo } from "../../app/env.ts";
import { setHostOrigin, useLive } from "../../app/live.ts";
import { native } from "../../app/native.ts";
import type { AppTile } from "../../app/types.ts";

type QuickItem = {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly symbol: string;
  readonly route: string;
};

const STATIC_ITEMS: readonly QuickItem[] = [
  { id: "home", label: "Home", detail: "Open Imp", symbol: "home", route: "/" },
  {
    id: "computer",
    label: "Computer",
    detail: "View your imp's computer",
    symbol: "computer",
    route: "/computer",
  },
  {
    id: "settings",
    label: "Settings",
    detail: "Preferences & Your Mac",
    symbol: "settings",
    route: "/settings",
  },
];

/** Loads the saved host address so Quick Ask's live `apps` stream starts cleanly. */
function useQuickAskHost() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const mac = native;

    if (!mac) {
      return nothingToUndo;
    }

    let current = true;

    const init = async () => {
      const saved = await mac.host();

      if (current && saved !== "") {
        setHostOrigin(saved);
        setReady(true);
      }
    };

    init().catch((cause: unknown) => {
      console.warn("quick-ask host:", cause);
    });

    return () => {
      current = false;
    };
  }, []);

  return ready;
}

function QuickAskList({
  query,
  items,
  selected,
  onAsk,
}: {
  readonly query: string;
  readonly items: readonly QuickItem[];
  readonly selected: number;
  readonly onAsk: () => void;
}) {
  const trimmed = query.trim();

  return (
    <div className="s-quick-ask-list">
      {trimmed !== "" && (
        <button
          className="s-quick-ask-row s-quick-ask-prompt"
          data-testid="quick-ask-submit"
          onClick={onAsk}
          type="button"
        >
          <Icon name="send" size={14} />
          <span className="t-body one-line s-grow">
            {`Ask Imp: “${trimmed}”`}
          </span>
          <span className="t-label ink-muted">Enter</span>
        </button>
      )}
      {items.map((item, i) => (
        <button
          className="s-quick-ask-row"
          data-selected={trimmed === "" && i === selected ? "true" : undefined}
          data-testid={`quick-ask-item-${item.id}`}
          key={item.id}
          onClick={() => {
            native?.quickAskGo(item.route);
          }}
          type="button"
        >
          <Icon name={item.symbol} size={14} />
          <span className="t-body one-line s-grow">{item.label}</span>
          <span className="t-label ink-muted">{item.detail}</span>
        </button>
      ))}
    </div>
  );
}

export function QuickAsk() {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const ready = useQuickAskHost();
  const apps = useLive<AppTile[]>("apps", [], ready);

  useEffect(() => {
    input.current?.focus();

    const mac = native;

    if (!mac) {
      return nothingToUndo;
    }

    return mac.onQuickAskOpen(() => {
      setQuery("");
      setSelected(0);
      input.current?.focus();
    });
  }, []);

  const items = useMemo(() => {
    const appItems: QuickItem[] = (apps.value ?? []).map((entry) => ({
      id: entry.id,
      label: entry.name,
      detail: "App",
      symbol: entry.symbol || "layers",
      route: `/${entry.id}`,
    }));

    const all = [...appItems, ...STATIC_ITEMS];
    const needle = query.trim().toLowerCase();

    if (needle === "") {
      return all.slice(0, 5);
    }

    return all
      .filter(
        (item) =>
          item.label.toLowerCase().includes(needle) ||
          item.detail.toLowerCase().includes(needle)
      )
      .slice(0, 4);
  }, [apps.value, query]);

  const ask = () => {
    const text = query.trim();

    if (text === "") {
      const target = items[selected];

      if (target) {
        native?.quickAskGo(target.route);
      }

      return;
    }

    setQuery("");
    native?.quickAskSend(text);
  };

  return (
    <div className="s-quick-ask" data-testid="quick-ask">
      <div className="s-quick-ask-bar">
        <Icon name="imp" size={22} />
        <input
          aria-label="Ask your imp"
          autoFocus
          className="s-quick-ask-input t-lead"
          data-testid="quick-ask-input"
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              native?.hideQuickAsk();
            } else if (event.key === "ArrowDown" && items.length > 0) {
              event.preventDefault();
              setSelected((i) => (i + 1) % items.length);
            } else if (event.key === "ArrowUp" && items.length > 0) {
              event.preventDefault();
              setSelected((i) => (i - 1 + items.length) % items.length);
            } else if (
              event.key === "Enter" &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              ask();
            }
          }}
          placeholder="Ask your imp, or jump to an app…"
          ref={input}
          value={query}
        />
        <span className="t-key">↵</span>
      </div>
      <QuickAskList
        items={items}
        onAsk={ask}
        query={query}
        selected={selected}
      />
    </div>
  );
}
