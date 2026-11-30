// Meetings, which the Mac app records and transcribes on the Mac (the Swift helper, Meetings.swift): the bar across the
// top of the page while a call is noticed, recorded or transcribed, and the sidebar's Record a meeting. Once the
// transcript is written it goes to the host, which gives it to the imp in a conversation of its own, and the Mac lets
// it go.
import { useEffect, useRef, useState } from "react";
import { Button } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { call } from "./live.ts";
import { type Meeting, native } from "./native.ts";
import type { Reply } from "./types.ts";

/** Whether the bar shows: a call to answer, a recording, a transcription, or one that failed. */
export const meetingShown = (m: Meeting | undefined) =>
  m !== undefined && m.available && ["offered", "recording", "transcribing", "failed"].includes(m.phase);

const headline = (m: Meeting) =>
  m.phase === "offered"
    ? `${m.app} call. Transcribe it?`
    : m.phase === "recording"
      ? `Recording ${m.title}`
      : m.phase === "transcribing"
        ? `Transcribing ${m.title}`
        : "The meeting couldn't be transcribed";

const line = (m: Meeting) =>
  m.phase === "offered"
    ? "Imp records both sides on this Mac, transcribes them here and hands your imp the transcript. Tell the others you're recording."
    : m.phase === "recording"
      ? m.note || "On this Mac. Tell the others you're recording."
      : m.phase === "transcribing"
        ? "On this Mac. Your imp gets the transcript in a thread of its own."
        : m.error;

const twoDigits = (n: number) => String(n).padStart(2, "0");

/** A meeting as the host takes it (`chatMeeting`): its title, when it began, how many minutes, and its transcript. */
export function handOver(m: Meeting) {
  const start = new Date(m.startedAt);
  const day = start.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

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

  told.current = opened;

  useEffect(() => {
    if (!native || !signedIn) {
      return undefined;
    }

    void native.meeting().then(setMeeting);
    void native.meetingDo("watch", "on").then(setMeeting);

    return native.onMeeting(setMeeting);
  }, [signedIn]);

  useEffect(() => {
    if (!native || !meeting || meeting.phase !== "done" || meeting.transcript === "" || handed.current === meeting.id) {
      return;
    }

    handed.current = meeting.id;
    void call<Reply>("chatMeeting", [handOver(meeting)]).then(async (reply) => {
      if (reply.ok && native) {
        setMeeting(await native.meetingDo("forget", ""));
        told.current();
      } else {
        handed.current = "";
      }
    });
  }, [meeting]);

  return meeting;
}

const act = (op: string, value = "") => {
  void native?.meetingDo(op, value);
};

export function MeetingBar({ meeting }: { readonly meeting: Meeting }) {
  const live = meeting.phase === "recording" || meeting.phase === "transcribing";
  const tone = meeting.phase === "recording" || meeting.phase === "failed" ? "danger" : "accent";

  return (
    <div className={`s-meeting-bar${meeting.phase === "failed" ? " s-failed" : ""}`} data-testid="meeting-bar" role="status">
      <span aria-hidden="true" className={`k-mark k-mark-8 k-mark-${tone}${live ? " pulses" : ""}`} />
      <div className="s-stack s-gap-xxs s-grow">
        <span className="t-label ink-strong one-line" data-testid="meeting-headline">
          {headline(meeting)}
        </span>
        <span className="t-small ink-muted one-line" data-testid="meeting-line">
          {line(meeting)}
        </span>
      </div>
      {meeting.phase === "offered" && (
        <>
          <Button onPress={() => act("dismiss")} testId="meeting-dismiss" variant="quiet">
            Not now
          </Button>
          <Button onPress={() => act("start")} testId="meeting-record" variant="primary">
            Transcribe
          </Button>
        </>
      )}
      {meeting.phase === "recording" && (
        <Button onPress={() => act("stop")} testId="meeting-stop" variant="danger">
          Stop and transcribe
        </Button>
      )}
      {meeting.phase === "failed" && (
        <Button onPress={() => act("forget")} testId="meeting-dismiss" variant="quiet">
          Dismiss
        </Button>
      )}
    </div>
  );
}

/** The sidebar's way to record a meeting no call app announced. */
export function MeetingEntry({ prefix }: { readonly prefix: string }) {
  return (
    <button className="s-place" data-testid={`${prefix}meeting-start`} onClick={() => act("start")} type="button">
      <Icon name="microphone" size={15} />
      <span className="t-body s-grow">Record a meeting</span>
    </button>
  );
}
