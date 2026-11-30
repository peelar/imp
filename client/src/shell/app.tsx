// Imp's shell, the root: where Imp stands (opening, onboarding, or set up), the three live streams it keeps (the
// account, the chat and the apps, which leaves the open app two of the five a page may hold, AGENTS.md), and the
// window around the page: the sidebar, the page and the chat beside it on a wide window, the tab bar and the drawer on
// a narrow one. The screens are in files named as the app names them; each reads what it needs with useShell().
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatPanel, Drawer, SidebarColumn, Splash, TabBar, type Update } from "./columns.tsx";
import { type Composer, useComposer } from "./composer-state.ts";
import { useFocused, useKeyboard, usePersisted, useStill, useTouch, useWide } from "./env.ts";
import { useKeys } from "./keys.ts";
import { type Live, call, hostOrigin, setHostOrigin, useLive } from "./live.ts";
import { useMacBridge } from "./mac.tsx";
import { MeetingBar, meetingShown, useMeeting } from "./meetings.tsx";
import { native } from "./native.ts";
import { go, type Place, usePlace } from "./nav.ts";
import { useNotices } from "./notices.ts";
import { Onboarding, type Step } from "./onboarding.tsx";
import { Page } from "./page.tsx";
import { NO_GITHUB, type Shell, ShellContext } from "./shell.ts";
import type { Account, AppTile, ChatState, Notice, Reply } from "./types.ts";
import { send } from "./use-call.ts";

/**
 * The host's address: the page's own origin on the web; in the Mac app the one the person saved (or the installer
 * wrote), "" before there is one, and undefined until the app has said.
 */
function useHostAddress() {
  const [address, setAddress] = useState<string | undefined>(native ? undefined : hostOrigin());

  useEffect(() => {
    void native?.host().then((saved) => {
      setHostOrigin(saved);
      setAddress(saved);
    });
  }, []);

  const connect = useCallback((next: string) => {
    void native?.setHost(next).then(() => {
      setHostOrigin(next);
      setAddress(next);
    });
  }, []);

  return [address, connect] as const;
}

type Stage =
  | { readonly kind: "opening" }
  | { readonly kind: "onboarding"; readonly step: Step }
  | { readonly kind: "shell"; readonly account: Account; readonly chat: ChatState };

/** Where Imp stands, from what the host answered so far. */
function stageOf(address: string | undefined, account: Live<Account>, chat: ChatState | undefined, firstBuild: boolean): Stage {
  if (address === undefined) {
    return { kind: "opening" };
  }

  if (address === "" || (native && account.error && !account.error.signedOut && !account.value)) {
    return { kind: "onboarding", step: "host" };
  }

  if (account.error?.signedOut) {
    return { kind: "onboarding", step: "cloud" };
  }

  const a = account.value;

  if (!a || a.status === "" || a.status === "checking") {
    return { kind: "opening" };
  }

  if (a.status !== "signedIn") {
    return { kind: "onboarding", step: "model" };
  }

  if (a.computer.status === "none" && a.edition !== "cloud") {
    return { kind: "onboarding", step: "computer" };
  }

  if (a.introduceApps && !firstBuild) {
    return { kind: "onboarding", step: "first-app" };
  }

  return chat && chat.current !== "" ? { kind: "shell", account: a, chat } : { kind: "opening" };
}

/**
 * Imp opens on the home page, a new chat, not on the conversation last open (the host keeps that one); opened on an
 * app's page on a wide window, on the chat beside that app. The chat stream opens once the host has moved to it, so the
 * last conversation never shows first. A host that refuses still lets the chat open, on the conversation it has.
 */
function useLanded(address: string | undefined, beside: string) {
  const [landed, setLanded] = useState(false);
  const asked = useRef(false);

  useEffect(() => {
    if (!address || asked.current) {
      return;
    }

    asked.current = true;
    void call("chatBeside", [beside])
      .catch(() => undefined)
      .finally(() => {
        setLanded(true);
      });
  }, [address, beside]);

  return landed;
}

/**
 * The host serves a newer build when it restarted on a new version: the page reloads into it. Only on the web: the Mac
 * app carries its own build, and its updater brings the next one.
 */
function useReloadOnNewVersion(version: string | undefined) {
  const first = useRef("");

  useEffect(() => {
    if (!version || native) {
      return;
    }

    if (first.current === "") {
      first.current = version;
    } else if (first.current !== version) {
      globalThis.location.reload();
    }
  }, [version]);
}

/** The Mac app's updater: a release ready beside the running app, and Restart, which puts it in place. */
function useUpdate(): Update | undefined {
  const [version, setVersion] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!native) {
      return undefined;
    }

    void native.update().then(setVersion);

    return native.onUpdate(setVersion);
  }, []);

  if (version === "") {
    return undefined;
  }

  return {
    version,
    busy,
    restart: () => {
      setBusy(true);
      void native?.restart().finally(() => {
        setBusy(false);
      });
    },
  };
}

/** Moves the focus into a message box once the page that holds it is on screen. */
const focusLater = (id: string) => {
  requestAnimationFrame(() => {
    document.getElementById(id)?.focus();
  });
};

type Parts = {
  readonly account: Account;
  readonly chat: ChatState;
  readonly apps: readonly AppTile[];
  readonly place: Place;
  readonly composer: Composer;
};

/** The shell every screen reads: what the host answered, where the person is, and what moves them elsewhere. */
function useShellValue({ account, chat, apps, place, composer }: Parts): Shell {
  const wide = useWide();
  const still = useStill();
  const touch = useTouch();
  const keyboard = useKeyboard();
  const focused = useFocused();
  const [drawer, setDrawer] = useState(false);
  const tabApp = apps.some((a) => a.id === place.page) ? place.page : "";
  const docked = wide && place.page !== "chat";
  const appTabs = useMemo(
    () => [...apps.map((a) => a.id), ...(account.computer.status === "none" ? [] : ["computer"])],
    [apps, account.computer.status]
  );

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
  const { clear, setDraft } = composer;

  return useMemo<Shell>(() => {
    const toChat = () => {
      setDrawer(false);
      go("chat");
    };

    return {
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
      go: (page, section = "") => {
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
      showChat: (id) => {
        toChat();
        if (id !== chat.current) {
          send("chatShow", id);
        }
      },
      showRoutine: (id) => {
        toChat();
        send("routinesOpen", id);
      },
      into: (text) => {
        setDraft(text);
        focusComposer();
      },
      focusComposer,
    };
  }, [account, chat, apps, place, tabApp, wide, docked, still, touch, keyboard, held, focused, appTabs, composer, drawer, clear, setDraft, focusComposer]);
}

/** The pages Imp has of its own, which every address but an app's names. */
const OWN = new Set(["chat", "settings", "tricks"]);

/**
 * Follows the shell's places: a page nothing shows (an app a flag keeps off, opened by its address) goes to the chat;
 * an app just added opens once the shell lists it; and beside an app on a wide window sits the chat about it.
 */
function usePlaces(shell: Shell, known: boolean, toOpen: string, opened: () => void) {
  const { apps, appTabs, place, tabApp, docked, directoryOn } = shell;

  // Only once the apps arrived: before, every app's address names nothing yet.
  useEffect(() => {
    if (!known) {
      return;
    }

    const shown = OWN.has(place.page) || appTabs.includes(place.page) || (place.page === "directory" && directoryOn);

    if (!shown) {
      go("chat", "", true);
    }
  }, [known, place.page, appTabs, directoryOn]);

  useEffect(() => {
    if (toOpen !== "" && apps.some((a) => a.id === toOpen)) {
      go(toOpen);
      opened();
    }
  }, [toOpen, apps, opened]);

  // The host keeps which app each chat is about, so a reload shows the same one.
  useEffect(() => {
    if (docked && tabApp !== "") {
      send("chatBeside", tabApp);
    }
  }, [docked, tabApp]);
}

function Window({ shell, update }: { readonly shell: Shell; readonly update: Update | undefined }) {
  const { account, wide, docked, drawer, go: open, showChat, showRoutine } = shell;
  const meeting = useMeeting(true, () => open("chat"));
  const focused = useFocused();
  const opener = useCallback(
    (notice: Notice) => {
      if (notice.kind === "routine") {
        showRoutine(notice.conversation);
      } else if (notice.conversation === "") {
        open("settings", "secrets");
      } else {
        showChat(notice.conversation);
      }
    },
    [open, showChat, showRoutine]
  );

  useNotices(account, true, focused, opener);
  useMacBridge(account, true);

  const bar = meeting !== undefined && meetingShown(meeting);
  const layout = `s-window${wide ? " s-wide" : " s-narrow"}${docked ? " s-docked" : ""}${bar ? " s-with-meeting" : ""}`;

  return (
    <ShellContext.Provider value={shell}>
      <div className={layout} data-testid="app">
        {bar && (
          <div className="s-meeting-slot">
            <MeetingBar meeting={meeting} />
          </div>
        )}
        <Page />
        {wide && <SidebarColumn meeting={meeting} update={update} />}
        {docked && <ChatPanel />}
        {!wide && <TabBar />}
        {!wide && drawer && <Drawer meeting={meeting} update={update} />}
      </div>
    </ShellContext.Provider>
  );
}

type SetUpProps = {
  readonly parts: Parts;
  /** Whether the apps arrived. */
  readonly known: boolean;
  readonly toOpen: string;
  readonly opened: () => void;
  readonly update: Update | undefined;
};

function SetUp({ parts, known, toOpen, opened, update }: SetUpProps) {
  const shell = useShellValue(parts);

  usePlaces(shell, known, toOpen, opened);

  return <Window shell={shell} update={update} />;
}

export function App() {
  const [address, connect] = useHostAddress();
  const place = usePlace();
  const wide = useWide();
  const composer = useComposer();
  const update = useUpdate();
  const [firstBuild, setFirstBuild] = usePersisted("first-build", false);
  const [toOpen, setToOpen] = useState("");
  const on = address !== undefined && address !== "";
  const account = useLive<Account>("account", [], on);
  const signedIn = account.value?.status === "signedIn";
  const landed = useLanded(address, wide && place.page !== "chat" ? place.page : "");
  const chat = useLive<ChatState>("chat", [], signedIn && landed);
  const apps = useLive<AppTile[]>("apps", [], signedIn);
  const stage = stageOf(address, account, chat.value, firstBuild);

  useReloadOnNewVersion(account.value?.version);

  // The app the imp built for the first app opens once its preview is in the shell, with the chat it was built in.
  useEffect(() => {
    const built = apps.value?.[0];

    if (firstBuild && built) {
      setFirstBuild(false);
      setToOpen(built.id);
    }
  }, [firstBuild, apps.value, setFirstBuild]);

  const opened = useCallback(() => {
    setToOpen("");
  }, []);

  if (stage.kind === "opening") {
    return <Splash />;
  }

  if (stage.kind === "onboarding") {
    return (
      <Onboarding
        account={account.value}
        hostAddress={address ?? ""}
        onBuild={async (ask) => {
          setFirstBuild(true);
          go("chat");

          const reply = await call<Reply>("chatSend", [ask, "", []]).catch(() => undefined);

          if (!reply?.ok) {
            setFirstBuild(false);
          }

          return reply?.ok === true;
        }}
        onCloudIn={() => {
          setHostOrigin(hostOrigin());
        }}
        onHost={connect}
        onSkip={async () => {
          const reply = await call<Reply>("appsInstall", ["github"]).catch(() => undefined);

          if (reply?.ok) {
            setToOpen("github");
          }

          return reply ? reply.error : "Your Imp didn't answer in time. Try again in a moment.";
        }}
        step={stage.step}
      />
    );
  }

  const parts = { account: stage.account, chat: stage.chat, apps: apps.value ?? [], place, composer };

  return <SetUp known={apps.value !== undefined} opened={opened} parts={parts} toOpen={toOpen} update={update} />;
}
