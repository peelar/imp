// What the shell reads of the window it is in: its width, whether motion is reduced, the pointer, the focus, the
// clock, and the appearance the person chose, which the page and every app's frame take.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { native } from "./native.ts";

/** Each media query the shell asks, matched once and kept. */
const lists = new Map<string, MediaQueryList>();

function mediaList(query: string) {
  let list = lists.get(query);

  if (!list) {
    list = globalThis.matchMedia(query);
    lists.set(query, list);
  }

  return list;
}

function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const list = mediaList(query);

      list.addEventListener("change", changed);

      return () => {
        list.removeEventListener("change", changed);
      };
    },
    () => mediaList(query).matches
  );
}

/** Wide enough for the three columns: the sidebar, the page, and the chat beside every page but the chat's own. */
export const useWide = () => useMedia("(min-width: 1280px)");

export const useStill = () => useMedia("(prefers-reduced-motion: reduce)");

export const useTouch = () => useMedia("(pointer: coarse)");

/**
 * The ⌘ chords are the app's in the Mac app (and an installed web app), where no browser takes them first: only there
 * does the screen hint at them.
 */
export const useKeyboard = () => {
  const fine = useMedia("(pointer: fine)");
  const installed = useMedia("(display-mode: standalone)");

  return fine && (native !== undefined || installed);
};

export function useFocused() {
  return useSyncExternalStore(
    (changed) => {
      globalThis.addEventListener("focus", changed);
      globalThis.addEventListener("blur", changed);

      return () => {
        globalThis.removeEventListener("focus", changed);
        globalThis.removeEventListener("blur", changed);
      };
    },
    () => document.hasFocus()
  );
}

/** The time now, a minute at a time. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 60_000);

    return () => {
      clearInterval(timer);
    };
  }, []);

  return now;
}

export type Scheme = "system" | "light" | "dark";

const SCHEME = "imp.scheme";

const isScheme = (value: unknown): value is Scheme =>
  value === "system" || value === "light" || value === "dark";

const saved =
  typeof localStorage === "undefined" ? null : localStorage.getItem(SCHEME);

let scheme: Scheme = isScheme(saved) ? saved : "system";
const schemeListeners = new Set<() => void>();

const applyScheme = () => {
  if (scheme === "system") {
    delete document.documentElement.dataset.scheme;
  } else {
    document.documentElement.dataset.scheme = scheme;
  }

  native?.setScheme(scheme);
};

applyScheme();

export function setScheme(next: Scheme) {
  scheme = next;
  localStorage.setItem(SCHEME, next);
  applyScheme();

  for (const listener of schemeListeners) {
    listener();
  }
}

/** The appearance the person chose: "system", "light" or "dark". */
export function useScheme() {
  return useSyncExternalStore(
    (changed) => {
      schemeListeners.add(changed);

      return () => {
        schemeListeners.delete(changed);
      };
    },
    () => scheme
  );
}

/** The appearance shown now, which an app's frame takes: the system's when the person chose none. */
export function useShownScheme(): "light" | "dark" {
  const chosen = useScheme();
  const dark = useMedia("(prefers-color-scheme: dark)");

  const system = dark ? "dark" : "light";

  return chosen === "system" ? system : chosen;
}

/** A value kept in this browser, or this Mac app, across visits, such as the first app being built. */
export function usePersisted(key: string, initial: boolean) {
  const [value, setValue] = useState(() => {
    const kept =
      typeof localStorage === "undefined"
        ? null
        : localStorage.getItem(`imp.${key}`);

    return kept === null ? initial : kept === "true";
  });

  const set = useCallback(
    (next: boolean) => {
      localStorage.setItem(`imp.${key}`, String(next));
      setValue(next);
    },
    [key]
  );

  return [value, set] as const;
}

/** An effect's cleanup when it set nothing up, such as a hook switched off. */
export const nothingToUndo = () => {
  // Nothing was set up, so there is nothing to undo.
};

/** Runs `tick` every `ms` while `on`, whatever `tick` closes over now. */
export function useEvery(on: boolean, ms: number, tick: () => void) {
  const latest = useRef(tick);

  // The latest `tick`, for the next time the timer fires.
  useEffect(() => {
    latest.current = tick;
  });

  useEffect(() => {
    if (!on) {
      return nothingToUndo;
    }

    const timer = setInterval(() => {
      latest.current();
    }, ms);

    return () => {
      clearInterval(timer);
    };
  }, [on, ms]);
}
