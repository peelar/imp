// The value every screen of the shell reads with useShell(): what the host answered, where the person is, what the
// window is like, and what moves the person elsewhere. app.tsx works out the parts and hands them in.
import { useCallback, useMemo, useState } from "react";
import type { Composer } from "../features/chat/composer-state.ts";
import { useFocused, useKeyboard, useStill, useTouch, useWide } from "./env.ts";
import { useKeys, useMenuCommands } from "./keys.ts";
import { go, type Place } from "./nav.ts";
import { NO_GITHUB, type Shell } from "./shell.ts";
import type { Account, AppTile, ChatState } from "./types.ts";
import { send } from "./use-call.ts";

/** Moves the focus into a message box once the page that holds it is on screen. */
const focusLater = (id: string) => {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`#${id}`)?.focus();
  });
};

export type Parts = {
  readonly account: Account;
  readonly chat: ChatState;
  readonly apps: readonly AppTile[];
  readonly place: Place;
  readonly composer: Composer;
};

/** The tabs of the apps, and the computer's once it has one. */
function useAppTabs(apps: readonly AppTile[], computer: string) {
  return useMemo(
    () => [
      ...apps.map((a) => a.id),
      ...(computer === "none" ? [] : ["computer"]),
    ],
    [apps, computer]
  );
}

type Mover = {
  readonly chat: ChatState;
  readonly clear: () => void;
  readonly setDraft: (text: string) => void;
  readonly setDrawer: (open: boolean) => void;
  readonly focusComposer: () => void;
};

/** What moves the person elsewhere: to a page, a new chat, home, a conversation or a routine, or into the composer. */
function moves({ chat, clear, setDraft, setDrawer, focusComposer }: Mover) {
  const toChat = () => {
    setDrawer(false);
    go("chat");
  };

  return {
    go: (page: string, section = "") => {
      setDrawer(false);
      go(page, section);
    },
    newChat: () => {
      toChat();
      clear();
      send("chatNew");
      focusLater("composer");
    },
    goHome: () => {
      toChat();

      if (chat.messages.length > 0 || chat.routine !== "") {
        clear();
        send("chatNew");
      }
    },
    showChat: (id: string) => {
      toChat();

      if (id !== chat.current) {
        send("chatShow", id);
      }
    },
    showRoutine: (id: string) => {
      toChat();
      send("routinesOpen", id);
    },
    into: (text: string) => {
      setDraft(text);
      focusComposer();
    },
    focusComposer,
  };
}

/** The shell every screen reads: what the host answered, where the person is, and what moves them elsewhere. */
export function useShellValue({
  account,
  chat,
  apps,
  place,
  composer,
}: Parts): Shell {
  const wide = useWide();
  const still = useStill();
  const touch = useTouch();
  const keyboard = useKeyboard();
  const focused = useFocused();
  const [drawer, setDrawer] = useState(false);
  const tabApp = apps.some((a) => a.id === place.page) ? place.page : "";
  const docked = wide && place.page !== "chat";

  const appTabs = useAppTabs(apps, account.computer.status);

  const focusComposer = useCallback(() => {
    if (docked) {
      focusLater("side-composer");
    } else {
      setDrawer(false);
      go("chat");
      focusLater("composer");
    }
  }, [docked]);

  const held = useKeys(focusComposer);

  useMenuCommands(focusComposer);
  const { clear, setDraft } = composer;

  return useMemo<Shell>(
    () => ({
      account,
      chat,
      apps,
      place,
      tabApp,
      wide,
      docked,
      still,
      touch,
      keyboard,
      keys: keyboard && held && focused,
      inCloud: account.edition === "cloud",
      directoryOn: account.flags.some((f) => f.key === "app-directory" && f.on),
      github: account.connections.find((c) => c.id === "github") ?? NO_GITHUB,
      appTabs,
      composer,
      drawer,
      setDrawer,
      ...moves({ chat, clear, setDraft, setDrawer, focusComposer }),
    }),
    [
      account,
      chat,
      apps,
      place,
      tabApp,
      wide,
      docked,
      still,
      touch,
      keyboard,
      held,
      focused,
      appTabs,
      composer,
      drawer,
      clear,
      setDraft,
      focusComposer,
    ]
  );
}
