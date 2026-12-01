// Imp's shell, the root: where Imp stands (opening, onboarding, or set up), the three live streams it keeps (the
// account, the chat and the apps, which leaves the open app two of the five a page may hold, AGENTS.md), and the
// window around the page: the sidebar, the page and the chat beside it on a wide window, the tab bar and the drawer on
// a narrow one. The screens are in files named as the app names them; each reads what it needs with useShell().
import { useCallback, useEffect, useRef, useState } from "react";
import type { Json } from "../kit/data.tsx";
import {
  ChatPanel,
  Drawer,
  SidebarColumn,
  Splash,
  TabBar,
  type Update,
} from "./columns.tsx";
import { useComposer } from "../features/chat/composer-state.ts";
import { nothingToUndo, useFocused, usePersisted, useWide } from "./env.ts";
import { type Live, call, hostOrigin, setHostOrigin, useLive } from "./live.ts";
import { useMacBridge } from "../features/mac/mac.tsx";
import {
  MeetingBar,
  meetingShown,
  useMeeting,
} from "../features/mac/meetings.tsx";
import { native } from "./native.ts";
import { go, usePlace } from "./nav.ts";
import { useNotices } from "./notices.ts";
import { Onboarding, type Step } from "../features/onboarding/onboarding.tsx";
import { Page } from "./page.tsx";
import { pageTitle, type Shell, ShellContext } from "./shell.ts";
import { type Parts, useShellValue } from "./shell-value.ts";
import type { Account, AppTile, ChatState, Notice, Reply } from "./types.ts";
import { send } from "./use-call.ts";

/**
 * The host's address: the page's own origin on the web; in the Mac app the one the person saved (or the installer
 * wrote), "" before there is one, and undefined until the app has said.
 */
function useHostAddress() {
  const [address, setAddress] = useState<string | undefined>(
    native ? undefined : hostOrigin()
  );

  useEffect(() => {
    const mac = native;

    if (!mac) {
      return nothingToUndo;
    }

    let current = true;

    const read = async () => {
      const saved = await mac.host();

      if (current) {
        setHostOrigin(saved);
        setAddress(saved);
      }
    };

    read().catch((cause: unknown) => {
      console.warn("host:", cause);
    });

    return () => {
      current = false;
    };
  }, []);

  const connect = useCallback((next: string) => {
    const save = async () => {
      await native?.setHost(next);
      setHostOrigin(next);
      setAddress(next);
    };

    save().catch((cause: unknown) => {
      console.warn("setHost:", cause);
    });
  }, []);

  return [address, connect] as const;
}

type Stage =
  | { readonly kind: "opening" }
  | { readonly kind: "onboarding"; readonly step: Step }
  | {
      readonly kind: "shell";
      readonly account: Account;
      readonly chat: ChatState;
    };

/** What the host answered so far, and whether the person asked for their first app. */
type Answered = {
  readonly address: string | undefined;
  readonly account: Live<Account>;
  readonly chat: ChatState | undefined;
  readonly firstBuild: boolean;
};

/** Where Imp stands, from what the host answered so far. */
function stageOf({ address, account, chat, firstBuild }: Answered): Stage {
  if (address === undefined) {
    return { kind: "opening" };
  }

  // The Mac app reached no host at the saved address, for a reason other than wanting to sign in.
  const unreached =
    native && account.error && !account.error.signedOut && !account.value;

  if (address === "" || unreached) {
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

  return chat && chat.current !== ""
    ? { kind: "shell", account: a, chat }
    : { kind: "opening" };
}

/**
 * Imp opens on the home page, a new chat, not on the conversation last open (the host keeps that one); opened on an
 * app's page on a wide window, on the chat beside that app. The chat stream opens once the host has moved to it, so the
 * last conversation never shows first. A host that refuses still lets the chat open, on the conversation it has.
 */
function useLanded(address: string | undefined, beside: string) {
  const [landed, setLanded] = useState(false);
  const asked = useRef("");
  const besideNow = useRef(beside);

  // The page the shell is on when it lands, read then: moving between pages later never lands again, which would put
  // a new chat in place of the conversation just opened.
  useEffect(() => {
    besideNow.current = beside;
  });

  useEffect(() => {
    if (!address || asked.current === address) {
      return nothingToUndo;
    }

    asked.current = address;

    let current = true;

    const land = async () => {
      try {
        await call("chatBeside", [besideNow.current]);
      } catch (cause) {
        console.warn("chatBeside:", cause);
      }

      if (current) {
        setLanded(true);
      }
    };

    land().catch((cause: unknown) => {
      console.warn("chatBeside:", cause);
    });

    // Left before the host answered (React's strict mode runs an effect twice): the next run asks again.
    return () => {
      current = false;
      asked.current = "";
    };
  }, [address]);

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
    const mac = native;

    if (!mac) {
      return nothingToUndo;
    }

    let current = true;

    const read = async () => {
      const ready = await mac.update();

      if (current) {
        setVersion(ready);
      }
    };

    read().catch((cause: unknown) => {
      console.warn("update:", cause);
    });

    const stop = mac.onUpdate(setVersion);

    return () => {
      current = false;
      stop();
    };
  }, []);

  if (version === "") {
    return undefined;
  }

  return {
    version,
    busy,
    restart: () => {
      setBusy(true);

      const restart = async () => {
        try {
          await native?.restart();
        } catch (cause) {
          console.warn("restart:", cause);
        }

        setBusy(false);
      };

      restart().catch((cause: unknown) => {
        console.warn("restart:", cause);
      });
    },
  };
}

/** The pages Imp has of its own, which every address but an app's names. */
const OWN = new Set(["chat", "settings", "tricks"]);

/**
 * Follows the shell's places: a page nothing shows (an app a flag keeps off, opened by its address) goes to the chat;
 * an app just added opens once the shell lists it; and beside an app on a wide window sits the chat about it.
 */
/** An app to open once the shell lists it, and what to do once it is open. */
type Opening = {
  /** Whether the apps arrived. */
  readonly known: boolean;
  readonly toOpen: string;
  readonly opened: () => void;
};

function usePlaces(shell: Shell, { known, toOpen, opened }: Opening) {
  const { apps, appTabs, place, tabApp, docked, directoryOn } = shell;

  // Only once the apps arrived: before, every app's address names nothing yet.
  useEffect(() => {
    if (!known) {
      return;
    }

    const shown =
      OWN.has(place.page) ||
      appTabs.includes(place.page) ||
      (place.page === "directory" && directoryOn);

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

function windowTitle(shell: Shell) {
  const { place, chat, apps, wide } = shell;

  if (place.page === "chat" && chat.routine !== "") {
    return `${chat.routine} — Imp`;
  }

  if (place.page === "chat") {
    return "Imp";
  }

  return `${pageTitle(place.page, apps, wide)} — Imp`;
}

/** Connects the shell to Mac-only desktop chrome: Tray/Dock apps, dynamic window title, deep links, Quick Ask, and Dock drops. */
function useDesktopIntegration(shell: Shell) {
  const { apps, composer } = shell;
  const sendNow = useRef(composer.send);
  const attachNow = useRef(composer.attachCaptured);

  useEffect(() => {
    sendNow.current = composer.send;
    attachNow.current = composer.attachCaptured;
  });

  useEffect(() => {
    native?.setApps(apps.map(({ id, name }) => ({ id, name })));
  }, [apps]);

  const title = windowTitle(shell);

  useEffect(() => {
    document.title = title;
    native?.setTitle(title);
  }, [title]);

  useEffect(() => {
    const mac = native;

    if (!mac) {
      return nothingToUndo;
    }

    const stopNav = mac.onNavigate((route) => {
      const [page = "", section = ""] = route.split("/").filter(Boolean);

      go(page || "chat", section);
    });

    const stopAsk = mac.onQuickAskSend((text) => {
      go("chat");
      sendNow.current("", text).catch((cause: unknown) => {
        console.warn("quickAskSend:", cause);
      });
    });

    const stopDrop = mac.onAttachFile((image) => {
      go("chat");
      attachNow.current(image).catch((cause: unknown) => {
        console.warn("attachFile:", cause);
      });
    });

    return () => {
      stopNav();
      stopAsk();
      stopDrop();
    };
  }, []);
}

function Window({
  shell,
  update,
}: {
  readonly shell: Shell;
  readonly update: Update | undefined;
}) {
  const {
    account,
    wide,
    docked,
    drawer,
    go: open,
    showChat,
    showRoutine,
  } = shell;

  const meeting = useMeeting(true, () => {
    open("chat");
  });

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

  useNotices({ account, signedIn: true, focused, open: opener });
  useMacBridge(account, true);
  useDesktopIntegration(shell);

  const bar = meeting !== undefined && meetingShown(meeting);
  const layout = `s-window${wide ? " s-wide" : " s-narrow"}${docked ? " s-docked" : ""}${bar ? " s-with-meeting" : ""}${focused ? "" : " s-inactive"}`;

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

  usePlaces(shell, { known, toOpen, opened });

  return <Window shell={shell} update={update} />;
}

/** A call's reply, or undefined when it did not reach the host, which it reports. */
async function answerOf(
  name: string,
  args: readonly Json[]
): Promise<Reply | undefined> {
  let reply: Reply | undefined;

  try {
    reply = await call<Reply>(name, args);
  } catch (cause) {
    console.warn(`${name}:`, cause);
  }

  return reply;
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

  const landed = useLanded(
    address,
    wide && place.page !== "chat" ? place.page : ""
  );

  const chat = useLive<ChatState>("chat", [], signedIn && landed);
  const apps = useLive<AppTile[]>("apps", [], signedIn);
  const stage = stageOf({ address, account, chat: chat.value, firstBuild });
  // The app the imp built for the first app opens once its preview is in the shell, with the chat it was built in.
  const built = firstBuild ? apps.value?.[0]?.id : undefined;
  const opening = toOpen === "" ? (built ?? "") : toOpen;

  useReloadOnNewVersion(account.value?.version);

  const opened = useCallback(() => {
    setToOpen("");

    if (firstBuild) {
      setFirstBuild(false);
    }
  }, [firstBuild, setFirstBuild]);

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

          const reply = await answerOf("chatSend", [ask, "", []]);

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
          const reply = await answerOf("appsInstall", ["github"]);

          if (reply?.ok) {
            setToOpen("github");
          }

          return reply
            ? reply.error
            : "Your Imp didn't answer in time. Try again in a moment.";
        }}
        step={stage.step}
      />
    );
  }

  const parts = {
    account: stage.account,
    chat: stage.chat,
    apps: apps.value ?? [],
    place,
    composer,
  };

  return (
    <SetUp
      known={apps.value !== undefined}
      opened={opened}
      parts={parts}
      toOpen={opening}
      update={update}
    />
  );
}
