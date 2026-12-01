// The shell's state every screen reads: what the host answers (the account, the chat, the apps), where the person is,
// how wide the window is, and what the screens do that moves the person elsewhere. app.tsx makes it; a screen reads it
// with useShell().
import { createContext, useContext } from "react";
import type { Composer } from "../features/chat/composer-state.ts";
import type { Place } from "./nav.ts";
import type { Account, AppTile, ChatState, Connection } from "./types.ts";

export type Shell = {
  readonly account: Account;
  readonly chat: ChatState;
  readonly apps: readonly AppTile[];
  readonly place: Place;
  /** The app the open page shows; "" for the imp's own pages. */
  readonly tabApp: string;
  /** Wide enough for the sidebar and the chat beside the page. */
  readonly wide: boolean;
  /** On a wide window, the chat sits beside every page but its own. */
  readonly docked: boolean;
  readonly still: boolean;
  readonly touch: boolean;
  /** The ⌘ chords are the app's here, and the screen hints at them. */
  readonly keyboard: boolean;
  /** ⌘ is held: each control shows its keys. */
  readonly keys: boolean;
  readonly inCloud: boolean;
  /** Whether the app directory's feature flag is on. */
  readonly directoryOn: boolean;
  /** GitHub, the one connection there is so far. */
  readonly github: Connection;
  /** The apps the sidebar and the tab bar show, in order, and the computer once there is one. */
  readonly appTabs: readonly string[];
  readonly composer: Composer;
  readonly drawer: boolean;
  readonly setDrawer: (open: boolean) => void;
  readonly go: (page: string, section?: string) => void;
  readonly newChat: () => void;
  readonly goHome: () => void;
  readonly showChat: (id: string) => void;
  readonly showRoutine: (id: string) => void;
  /** Starts a message for the person, in the composer on screen. */
  readonly into: (text: string) => void;
  readonly focusComposer: () => void;
};

export const ShellContext = createContext<Shell | undefined>(undefined);

export function useShell() {
  const shell = useContext(ShellContext);

  if (!shell) {
    throw new Error("A screen of the shell is shown outside it.");
  }

  return shell;
}

export const NO_GITHUB: Connection = {
  id: "github",
  label: "GitHub",
  status: "off",
  code: "",
  url: "",
  login: "",
  error: "",
};

/** What an app is called, by its id; a page of the imp's own by its name. */
export function pageTitle(
  page: string,
  apps: readonly AppTile[],
  wide: boolean
) {
  const titles = new Map([
    ["chat", wide ? "Chat" : "Imp"],
    ["settings", "Settings"],
    ["computer", "Computer"],
    ["tricks", "Tricks"],
    ["directory", "App directory"],
  ]);

  return (
    titles.get(page) ??
    apps.find((app) => app.id === page)?.name ??
    `${page.slice(0, 1).toUpperCase()}${page.slice(1)}`
  );
}

export function pageSymbol(page: string, apps: readonly AppTile[]) {
  const symbols = new Map([
    ["chat", "messages"],
    ["settings", "settings"],
    ["computer", "computer"],
  ]);

  return (
    symbols.get(page) ?? apps.find((app) => app.id === page)?.symbol ?? "layers"
  );
}
