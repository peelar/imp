// The keyboard. A chord presses the control on screen that names it in `aria-keyshortcuts` (⌘N New chat, ⌘S Save, ⌘R
// a routine's Run now, ⌘. Stop, ⌘1 to ⌘9 the apps, ⌘, Settings, ⌃⌘S the drawer, Escape a drawer's Close), so a screen
// declares a shortcut where it draws the control, and a screen reader hears it. ⌘L, which no button holds, moves the
// focus to the message box. ⌘ held on its own for a moment shows every control's keys, until it is let go. In the Mac
// app, the same controls are its menu bar's commands (`useMenuCommands`).
import { useEffect, useRef, useState } from "react";
import { nothingToUndo } from "./env.ts";
import { native } from "./native.ts";

/** The attribute a control declares its chords in, space-separated, and every control that does. */
const KEYSHORTCUTS = "aria-keyshortcuts";
const DECLARED = `[${KEYSHORTCUTS}]`;

const chordsOf = (element: HTMLElement) =>
  element.getAttribute(KEYSHORTCUTS)?.split(" ") ?? [];

/** The keys `aria-keyshortcuts` names other than by their code. */
const NAMED = new Map([
  ["Comma", ","],
  ["Period", "."],
  ["Escape", "Escape"],
  ["Enter", "Enter"],
]);

/** A key as `aria-keyshortcuts` names it, by the key under the finger whatever the layout types there. */
const keyOf = (event: KeyboardEvent) => {
  if (event.code.startsWith("Key")) {
    return event.code.slice(3);
  }

  if (event.code.startsWith("Digit")) {
    return event.code.slice(5);
  }

  return NAMED.get(event.code) ?? event.key;
};

const chordOf = (event: KeyboardEvent) =>
  [
    event.ctrlKey ? "Control" : "",
    event.altKey ? "Alt" : "",
    event.shiftKey ? "Shift" : "",
    event.metaKey ? "Meta" : "",
    keyOf(event),
  ]
    .filter(Boolean)
    .join("+");

/** On screen, and not disabled: a control a chord or the menu bar can press. */
const usable = (element: HTMLElement) =>
  element.getClientRects().length > 0 &&
  !element.closest("[inert], [hidden]") &&
  !(element instanceof HTMLButtonElement && element.disabled);

/** The enabled control on screen that answers to `chord`, the first in the page's order. */
function controlFor(chord: string) {
  return [...document.querySelectorAll<HTMLElement>(DECLARED)].find(
    (element) =>
      chordsOf(element).some((declared) => declared === chord) &&
      usable(element)
  );
}

/**
 * Listens for chords while the shell is up, and answers whether ⌘ is held for the hints. `focusComposer` is ⌘L.
 * Escape inside a field is the field's; every other chord is the app's.
 */
export function useKeys(focusComposer: () => void) {
  const [held, setHeld] = useState(false);
  const focusNow = useRef(focusComposer);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The latest `focusComposer`, for the next ⌘L.
  useEffect(() => {
    focusNow.current = focusComposer;
  });

  useEffect(() => {
    const release = () => {
      clearTimeout(timer.current);
      setHeld(false);
    };

    const down = (event: KeyboardEvent) => {
      clearTimeout(timer.current);

      if (
        event.key === "Meta" &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        timer.current = setTimeout(() => {
          setHeld(true);
        }, 400);

        return;
      }

      const chord = chordOf(event);

      if (chord === "Meta+L") {
        event.preventDefault();
        focusNow.current();

        return;
      }

      // An open dialog takes Escape itself.
      const plain = !event.metaKey && !event.ctrlKey;

      if (
        (plain && chord !== "Escape") ||
        (chord === "Escape" && document.querySelector("dialog[open]"))
      ) {
        return;
      }

      const control = controlFor(chord);

      if (control) {
        event.preventDefault();
        control.click();
      }
    };

    const up = (event: KeyboardEvent) => {
      if (!event.metaKey) {
        release();
      }
    };

    globalThis.addEventListener("keydown", down);
    globalThis.addEventListener("keyup", up);
    // A key let go while another window has the focus sends no keyup.
    globalThis.addEventListener("blur", release);

    return () => {
      release();
      globalThis.removeEventListener("keydown", down);
      globalThis.removeEventListener("keyup", up);
      globalThis.removeEventListener("blur", release);
    };
  }, []);

  return held;
}

/** The control's name, as the menu bar shows it: its label, or the words it shows, without the hints beside them. */
function nameOf(element: HTMLElement) {
  const label = element.getAttribute("aria-label")?.trim() ?? "";

  if (label !== "") {
    return label;
  }

  const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let name = "";

  for (let text = words.nextNode(); text; text = words.nextNode()) {
    if (!text.parentElement?.closest("[aria-hidden='true']")) {
      name += text.textContent ?? "";
    }
  }

  return name.trim();
}

/** Each chord with ⌘ or ⌃ that a control on screen answers to, by that control's name, in the page's order. */
function commandsOnScreen() {
  const seen = new Map<string, string>();

  for (const element of document.querySelectorAll<HTMLElement>(DECLARED)) {
    const name = nameOf(element);

    for (const chord of name !== "" && usable(element)
      ? chordsOf(element)
      : []) {
      if (/(Meta|Control)\+/.test(chord) && !seen.has(chord)) {
        seen.set(chord, name);
      }
    }
  }

  return [...seen].map(([chord, label]) => ({ chord, label }));
}

/**
 * In the Mac app, keeps its menu bar's commands to the controls on screen, and presses the one chosen there. The
 * screen is read again once a frame at most, after anything that may change it, and the menu set only when it differs.
 */
export function useMenuCommands(focusComposer: () => void) {
  const focusNow = useRef(focusComposer);

  useEffect(() => {
    focusNow.current = focusComposer;
  });

  useEffect(() => {
    const mac = native;

    if (!mac) {
      return nothingToUndo;
    }

    let last = "";
    let frame = 0;

    const report = () => {
      frame = 0;

      const commands = commandsOnScreen();
      const now = JSON.stringify(commands);

      if (now !== last) {
        last = now;
        mac.setCommands(commands);
      }
    };

    const later = () => {
      frame ||= requestAnimationFrame(report);
    };

    const watcher = new MutationObserver(later);
    // A narrower window hides some controls with no change to the page: the drawer, the chat beside an app.
    const sizes = new ResizeObserver(later);

    watcher.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        KEYSHORTCUTS,
        "aria-label",
        "disabled",
        "hidden",
        "inert",
        "class",
      ],
    });
    sizes.observe(document.documentElement);
    report();

    const stop = mac.onCommand((chord) => {
      if (chord === "Meta+L") {
        focusNow.current();

        return;
      }

      controlFor(chord)?.click();
    });

    return () => {
      watcher.disconnect();
      sizes.disconnect();
      cancelAnimationFrame(frame);
      stop();
    };
  }, []);
}
