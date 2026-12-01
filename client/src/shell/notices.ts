// Notifications: what the host noticed while the person was away (a routine's finding, a key the imp asks for, a
// finished reply), shown while no Imp window is in front, and what waits on the person on the app's badge. A page tells
// only what comes after it opened: opening Imp does not tell again what happened before.
import { useCallback, useEffect, useRef, useState } from "react";
import { native } from "./native.ts";
import type { Account, Notice } from "./types.ts";
import { runOn } from "./use-call.ts";

type Permission = "default" | "granted" | "denied";

const available = typeof Notification !== "undefined";

/** Whether this device may notify, and the ask for it. */
export function useNotifications() {
  const [state, setState] = useState<Permission>(
    available ? Notification.permission : "denied"
  );

  const [asking, setAsking] = useState(false);

  const ask = useCallback(() => {
    if (!available) {
      return;
    }

    setAsking(true);

    const request = async () => {
      setState(await Notification.requestPermission());
      setAsking(false);
    };

    runOn("notifications", request());
  }, []);

  return { available, state, asking, ask };
}

const tagOf = (n: Notice) =>
  n.kind === "key" ? "key" : `conversation-${n.conversation}`;

/** Opens what a notice is about: its conversation, the chat that asked for a key, or Settings for an old request. */
export type NoticeOpener = (notice: Notice) => void;

/** Shows one notice; a click brings Imp to the front and opens what it is about. */
function tell(notice: Notice, open: NoticeOpener) {
  const shown = new Notification(notice.title, {
    body: notice.body,
    tag: tagOf(notice),
  });

  // A notice is clicked at most once: it closes on the click.
  shown.addEventListener(
    "click",
    () => {
      globalThis.focus();
      open(notice);
      shown.close();
    },
    { once: true }
  );
}

/**
 * Tells the person what is new while no Imp window is in front, at most three at once, oldest first, and keeps the
 * badge on the count of what waits on them: routines with a run they have not opened, and keys the imp asked for.
 */
export function useNotices({
  account,
  signedIn,
  focused,
  open,
}: {
  readonly account: Account | undefined;
  readonly signedIn: boolean;
  readonly focused: boolean;
  readonly open: NoticeOpener;
}) {
  const seen = useRef(-1);
  const opener = useRef(open);

  // The latest `open`, for a notice clicked after this render.
  useEffect(() => {
    opener.current = open;
  });

  const newest = account?.notices[0]?.at ?? 0;

  useEffect(() => {
    if (!account || !signedIn) {
      return;
    }

    const before = seen.current;

    seen.current = newest;

    if (
      before < 0 ||
      focused ||
      !available ||
      Notification.permission !== "granted"
    ) {
      return;
    }

    for (const notice of account.notices.slice(0, 3).toReversed()) {
      if (notice.at > before) {
        tell(notice, (told) => {
          opener.current(told);
        });
      }
    }
  }, [account, newest, signedIn, focused]);

  const waiting = account
    ? account.routines.filter((r) => r.unread).length +
      account.secrets.requests.length
    : 0;

  useEffect(() => {
    if (!signedIn) {
      return;
    }

    if (native) {
      native.badge(waiting);
    } else if ("setAppBadge" in navigator) {
      runOn(
        "badge",
        waiting > 0 ? navigator.setAppBadge(waiting) : navigator.clearAppBadge()
      );
    }
  }, [waiting, signedIn]);
}
