// Meetings, which the Mac app records and transcribes on the Mac (the Swift helper, Meetings.swift): the bar across the
// top of the page while a call is noticed, recorded or transcribed, and the sidebar's Record a meeting. Once the
// transcript is written it goes to the host, which gives it to the imp in a conversation of its own, and the Mac lets
// it go.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { call } from "../../app/live.ts";
import { nothingToUndo } from "../../app/env.ts";
import { type Meeting, type Native, native } from "../../app/native.ts";
import type { Reply } from "../../app/types.ts";
import { runOn } from "../../app/use-call.ts";

/** Whether the bar shows: a call to answer, a recording, a transcription, or one that failed. */
export const meetingShown = (m: Meeting | undefined) =>
  m !== undefined &&
  m.available &&
  ["offered", "recording", "transcribing", "failed"].includes(m.phase);

function headline(m: Meeting) {
  if (m.phase === "offered") {
    return `${m.app} call. Transcribe it?`;
  }

  if (m.phase === "recording") {
    return `Recording ${m.title}`;
  }

  return m.phase === "transcribing"
    ? `Transcribing ${m.title}`
    : "The meeting couldn't be transcribed";
}

function line(m: Meeting) {
  if (m.phase === "offered") {
    return "Imp records both sides on this Mac, transcribes them here and hands your imp the transcript. Tell the others you're recording.";
  }

  if (m.phase === "recording") {
    return m.note || "On this Mac. Tell the others you're recording.";
  }

  return m.phase === "transcribing"
    ? m.note ||
        "On this Mac. Your imp gets the transcript in a thread of its own."
    : m.error;
}

const twoDigits = (n: number) => String(n).padStart(2, "0");

/** A meeting as the host takes it (`chatMeeting`): its title, when it began, how many minutes, and its transcript. */
function handOver(m: Meeting) {
  const start = new Date(m.startedAt);

  const day = start.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return {
    title: m.title,
    when: `${day}, ${twoDigits(start.getHours())}:${twoDigits(start.getMinutes())}`,
    minutes: Math.max(1, Math.round((m.endedAt - m.startedAt) / 60_000)),
    transcript: m.transcript,
  };
}

/**
 * The meeting on this Mac, while signed in: it watches for calls, and hands each transcript to the host once it is
 * written, then opens its conversation. Undefined on the web.
 */
export function useMeeting(signedIn: boolean, opened: () => void) {
  const [meeting, setMeeting] = useState<Meeting>();
  const handed = useRef("");
  const told = useRef(opened);

  // The latest `opened`, for a transcript handed over after this render.
  useEffect(() => {
    told.current = opened;
  });

  useEffect(() => {
    const mac = native;

    if (!mac || !signedIn) {
      return nothingToUndo;
    }

    let current = true;

    // How the meeting stands now, and once the Mac watches for calls: each shown as it arrives.
    const show = async (asked: Promise<Meeting>) => {
      const now = await asked;

      if (current) {
        setMeeting(now);
      }
    };

    runOn("meeting", show(mac.meeting()));
    runOn("meeting watch", show(mac.meetingDo("watch", "on")));
    // The first time, the Mac picks a speech model for its language and starts downloading it, so a meeting is ready
    // to transcribe without a step to choose one.
    runOn("speech prepare", mac.speechDo("prepare", ""));

    const stop = mac.onMeeting(setMeeting);

    return () => {
      current = false;
      stop();
    };
  }, [signedIn]);

  /** Hands a written transcript to the host, then lets the Mac forget it and opens its conversation. */
  const deliver = useCallback(async (done: Meeting, mac: Native) => {
    const reply = await call<Reply>("chatMeeting", [handOver(done)]);

    if (!reply.ok) {
      handed.current = "";

      return;
    }

    setMeeting(await mac.meetingDo("forget", ""));
    told.current();
  }, []);

  useEffect(() => {
    const ready =
      meeting?.phase === "done" &&
      meeting.transcript !== "" &&
      handed.current !== meeting.id;

    if (native && meeting && ready) {
      handed.current = meeting.id;
      runOn("chatMeeting", deliver(meeting, native));
    }
  }, [meeting, deliver]);

  return meeting;
}

const act = (op: string, value = "") => {
  if (native) {
    runOn(`meeting ${op}`, native.meetingDo(op, value));
  }
};

const elapsedLabel = (startedAt: number, now: number) => {
  const total = Math.max(0, Math.floor((now - startedAt) / 1000));

  return `${twoDigits(Math.floor(total / 60))}:${twoDigits(total % 60)}`;
};

export function MeetingBar({ meeting }: { readonly meeting: Meeting }) {
  const [tick, setTick] = useState(() => Date.now());
  const recording = meeting.phase === "recording";

  useEffect(() => {
    if (!recording) {
      return nothingToUndo;
    }

    const timer = setInterval(() => {
      setTick(Date.now());
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, [recording]);

  const live = recording || meeting.phase === "transcribing";

  const tone = recording || meeting.phase === "failed" ? "danger" : "accent";

  return (
    <output
      className={`s-meeting-bar${meeting.phase === "failed" ? " s-failed" : ""}`}
      data-testid="meeting-bar"
    >
      <span
        aria-hidden="true"
        className={`k-mark k-mark-8 k-mark-${tone}${live ? " pulses" : ""}`}
      />
      <div className="s-stack s-gap-xxs s-grow">
        <div className="s-inline s-gap-sm">
          <span
            className="t-label ink-strong one-line"
            data-testid="meeting-headline"
          >
            {headline(meeting)}
          </span>
          {recording && meeting.startedAt > 0 && (
            <span className="t-mono ink-muted" data-testid="meeting-elapsed">
              {elapsedLabel(meeting.startedAt, tick)}
            </span>
          )}
        </div>
        <span className="t-small ink-muted one-line" data-testid="meeting-line">
          {line(meeting)}
        </span>
      </div>
      {meeting.phase === "offered" && (
        <>
          <Button
            onPress={() => {
              act("dismiss");
            }}
            testId="meeting-dismiss"
            variant="quiet"
          >
            Not now
          </Button>
          <Button
            onPress={() => {
              act("start");
            }}
            testId="meeting-record"
            variant="primary"
          >
            Transcribe
          </Button>
        </>
      )}
      {meeting.phase === "recording" && (
        <Button
          onPress={() => {
            act("stop");
          }}
          testId="meeting-stop"
          variant="danger"
        >
          Stop and transcribe
        </Button>
      )}
      {meeting.phase === "failed" && (
        <Button
          onPress={() => {
            act("forget");
          }}
          testId="meeting-dismiss"
          variant="quiet"
        >
          Dismiss
        </Button>
      )}
    </output>
  );
}

/** The sidebar's way to record a meeting no call app announced. */
export function MeetingEntry({ prefix }: { readonly prefix: string }) {
  return (
    <button
      className="s-place"
      data-testid={`${prefix}meeting-start`}
      onClick={() => {
        act("start");
      }}
      type="button"
    >
      <Icon name="microphone" size={15} />
      <span className="t-body s-grow">Record a meeting</span>
    </button>
  );
}
