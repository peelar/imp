// The keyboard. A chord presses the control on screen that names it in `aria-keyshortcuts` (⌘N New chat, ⌘S Save, ⌘R
// a routine's Run now, ⌘. Stop, ⌘1 to ⌘9 the apps, ⌘, Settings, ⌃⌘S the drawer, Escape a drawer's Close), so a screen
// declares a shortcut where it draws the control, and a screen reader hears it. ⌘L, which no button holds, moves the
// focus to the message box. ⌘ held on its own for a moment shows every control's keys, until it is let go.
import { useEffect, useRef, useState } from "react";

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

const shown = (element: HTMLElement) =>
  element.getClientRects().length > 0 && !element.closest("[inert], [hidden]");

/** The enabled control on screen that answers to `chord`, the first in the page's order. */
function controlFor(chord: string) {
  const all = document.querySelectorAll<HTMLElement>("[aria-keyshortcuts]");

  return [...all].find(
    (element) =>
      element.getAttribute("aria-keyshortcuts")?.split(" ").includes(chord) ===
        true &&
      !(element instanceof HTMLButtonElement && element.disabled) &&
      shown(element)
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
