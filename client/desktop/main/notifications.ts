// Native macOS notifications, Dock bounce for urgent asks, call-detected notification actions (so an offer reaches the
// person even when Imp sits behind Zoom or has no open window), and power-save blocking while a meeting records or
// transcribes so macOS App Nap never stalls audio capture.
import { app, Notification, powerSaveBlocker } from "electron";

export type NoticeInput = {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly urgent: boolean;
};

type CallActions = {
  readonly onReveal: () => void;
  readonly onTranscribe: () => void;
  readonly onDismiss: () => void;
};

/** Keeps references to active Notification instances until closed so macOS delivers click callbacks. */
const active = new Map<string, Notification>();
let callNotice: Notification | undefined;
let lastOfferedId = "";
let sleepBlocker: number | undefined;

/** Shows a native notification; clicking it reveals Imp and hands `id` back to the renderer to open. */
export function showNotification(
  notice: NoticeInput,
  onClick: (id: string) => void
) {
  if (!Notification.isSupported()) {
    return;
  }

  active.get(notice.id)?.close();

  const shown = new Notification({
    title: notice.title,
    body: notice.body,
  });

  active.set(notice.id, shown);
  shown.once("click", () => {
    active.delete(notice.id);
    onClick(notice.id);
  });
  shown.once("close", () => {
    active.delete(notice.id);
  });
  shown.show();

  if (notice.urgent && process.platform === "darwin") {
    app.dock?.bounce("informational");
  }
}

/** Keeps the Mac awake for audio capture/transcription, and offers to transcribe detected calls over other apps. */
export function syncMeetingPresence(
  meeting: {
    readonly phase: string;
    readonly app: string;
    readonly id: string;
  },
  focused: boolean,
  actions: CallActions
) {
  const busy =
    meeting.phase === "recording" || meeting.phase === "transcribing";

  if (busy && sleepBlocker === undefined) {
    sleepBlocker = powerSaveBlocker.start("prevent-app-suspension");
  } else if (!busy && sleepBlocker !== undefined) {
    powerSaveBlocker.stop(sleepBlocker);
    sleepBlocker = undefined;
  }

  if (meeting.phase !== "offered") {
    callNotice?.close();
    callNotice = undefined;

    return;
  }

  if (
    focused ||
    !Notification.isSupported() ||
    meeting.id === "" ||
    meeting.id === lastOfferedId
  ) {
    return;
  }

  lastOfferedId = meeting.id;
  callNotice?.close();

  const shown = new Notification({
    title: `${meeting.app || "Call"} detected`,
    body: "Transcribe this call on your Mac?",
    actions: [{ type: "button", text: "Transcribe" }],
    closeButtonText: "Not now",
  });

  callNotice = shown;
  shown.once("action", () => {
    callNotice = undefined;
    actions.onTranscribe();
  });
  shown.once("click", () => {
    callNotice = undefined;
    actions.onReveal();
  });
  shown.once("close", () => {
    if (callNotice === shown) {
      callNotice = undefined;
      actions.onDismiss();
    }
  });
  shown.show();
}

/** Releases any active power-save blocker when the app quits. */
export function releaseNotifications() {
  if (sleepBlocker !== undefined) {
    powerSaveBlocker.stop(sleepBlocker);
    sleepBlocker = undefined;
  }

  for (const notice of active.values()) {
    notice.close();
  }

  active.clear();
  callNotice?.close();
  callNotice = undefined;
}
