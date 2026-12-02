// Settings → Your Mac → Transcription: the speech models meetings are transcribed with on this Mac (the Swift helper,
// SpeechModels.swift). Imp picks one for the Mac's language and downloads it once the Mac app is set up, so this is
// only for choosing another, following a download, or freeing the space a model takes. Split from mac.tsx, which lays
// out the page.
import { useEffect, useState } from "react";
import { Badge } from "../../kit/blocks.tsx";
import { Button, IconButton } from "../../kit/controls.tsx";
import { Section } from "../../kit/layout.tsx";
import { nothingToUndo } from "../../app/env.ts";
import { native, type Speech, type SpeechModel } from "../../app/native.ts";
import { SettingsRow } from "../../app/parts.tsx";
import { runOn } from "../../app/use-call.ts";

const APPLE = "apple";

const size = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

/** Does `op` for `model` and shows the state it answers. */
const act = (op: string, model: string, show: (speech: Speech) => void) => {
  const mac = native;

  if (mac) {
    const run = async () => {
      show(await mac.speechDo(op, model));
    };

    runOn(`speech ${op}`, run());
  }
};

function ModelRow({
  model,
  chosen,
  show,
}: {
  readonly model: SpeechModel;
  readonly chosen: boolean;
  readonly show: (speech: Speech) => void;
}) {
  const { status } = model;
  const failed = status === "failed";

  let detail = `${model.about} ${size(model.bytes)}.`;

  if (status === "downloading") {
    detail = `Downloading, ${Math.round(model.progress * 100)}% of ${size(model.bytes)}.`;
  } else if (failed) {
    detail = model.error;
  }

  let action = "Use";

  if (chosen) {
    action = failed ? "Try again" : "Download";
  }

  return (
    <SettingsRow testId={`speech-${model.id}`}>
      <div className="s-stack s-gap-xxs s-grow">
        <span className="s-inline s-gap-sm">
          <span className="t-lead">{model.name}</span>
          {model.recommended && <Badge>Recommended</Badge>}
        </span>
        <span
          className={`t-small ${failed ? "ink-danger" : "ink-muted"}`}
          data-testid={`speech-${model.id}-detail`}
        >
          {detail}
        </span>
      </div>
      {status === "downloading" && (
        <IconButton
          icon="close"
          label={`Stop downloading ${model.name}`}
          onPress={() => {
            act("cancel", model.id, show);
          }}
          testId={`speech-${model.id}-cancel`}
        />
      )}
      {status === "ready" && !chosen && (
        <IconButton
          icon="trash"
          label={`Remove ${model.name} from this Mac`}
          onPress={() => {
            act("remove", model.id, show);
          }}
          testId={`speech-${model.id}-remove`}
        />
      )}
      {status === "ready" && chosen ? (
        <Badge tone="success">In use</Badge>
      ) : (
        status !== "downloading" && (
          <Button
            onPress={() => {
              act("choose", model.id, show);
            }}
            testId={`speech-${model.id}-use`}
            variant="secondary"
          >
            {action}
          </Button>
        )
      )}
    </SettingsRow>
  );
}

/** The models for the Mac's language, and Apple's recognizer, each one to choose. */
export function TranscriptionSection() {
  const [speech, setSpeech] = useState<Speech>();

  useEffect(() => {
    const mac = native;

    if (!mac) {
      return nothingToUndo;
    }

    let current = true;

    const read = async () => {
      const now = await mac.speech();

      if (current) {
        setSpeech(now);
      }
    };

    runOn("speech", read());

    const stop = mac.onSpeech(setSpeech);

    return () => {
      current = false;
      stop();
    };
  }, []);

  if (!speech || speech.models.length === 0) {
    return null;
  }

  const appleChosen = speech.choice === APPLE;

  return (
    <Section
      note={`Meetings are transcribed on this Mac, in ${speech.language}. The audio never leaves it.`}
      title="Transcription"
    >
      {speech.models.map((model) => (
        <ModelRow
          chosen={speech.choice === model.id}
          key={model.id}
          model={model}
          show={setSpeech}
        />
      ))}
      <SettingsRow testId="speech-apple">
        <div className="s-stack s-gap-xxs s-grow">
          <span className="t-lead">Apple</span>
          <span className="t-small ink-muted">
            Built into macOS. Some languages aren&apos;t available.
          </span>
        </div>
        {appleChosen ? (
          <Badge tone="success">In use</Badge>
        ) : (
          <Button
            onPress={() => {
              act("choose", APPLE, setSpeech);
            }}
            testId="speech-apple-use"
            variant="secondary"
          >
            Use
          </Button>
        )}
      </SettingsRow>
    </Section>
  );
}
