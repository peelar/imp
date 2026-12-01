// Dictation into the composer. In the Mac app, Apple's recognizer on the Mac listens (the Swift helper, through
// desktop/main/main.ts); in a browser, the browser's own speech recognition, where it has one. The words it is still unsure
// of show above the field until they are final, and join the draft as they settle.
import { useCallback, useEffect, useRef, useState } from "react";
import { native } from "../../app/native.ts";

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal: boolean }
        >;
      }) => void)
    | null;
  addEventListener: (
    type: "error",
    listener: (event: { error: string }) => void,
    options: { readonly once: boolean }
  ) => void;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

/** Whether a global is a speech recognizer a browser offers: a constructor, with the Web Speech API's members. */
const isRecognizer = (found: unknown): found is new () => Recognition =>
  typeof found === "function";

/** The browser's speech recognizer, when it has one: standard, or Chrome's and Safari's prefixed one. */
function browserRecognizer() {
  const found =
    ("SpeechRecognition" in window ? window.SpeechRecognition : undefined) ??
    ("webkitSpeechRecognition" in window
      ? window.webkitSpeechRecognition
      : undefined);

  return isRecognizer(found) ? found : undefined;
}

const Browser = browserRecognizer();

/** Why dictation stopped or did not start; "" for none worth saying (the person stopped it, or it heard nothing). */
function dictationTrouble(code: string) {
  if (code === "" || code === "aborted" || code === "no-speech") {
    return "";
  }

  if (code === "not-allowed" || code === "NotAllowedError") {
    return "Dictation needs the microphone. Allow it for Imp and try again.";
  }

  if (code === "audio-capture") {
    return "No microphone could be opened for dictation.";
  }

  if (code === "network" || code === "service-not-allowed") {
    return "The speech service did not answer. Try again.";
  }

  return code.includes(" ") ? code : `Dictation stopped (${code}).`;
}

/** What a browser's recognizer tells as it listens. */
type Hearing = {
  /** A stretch of words it settled on. */
  readonly heard: (words: string) => void;
  /** The words it is still unsure of. */
  readonly unsure: (words: string) => void;
  readonly failed: (code: string) => void;
  readonly ended: () => void;
};

/** Starts the browser's recognizer listening, and answers it. */
function listen(Made: new () => Recognition, hearing: Hearing) {
  const listening = new Made();

  listening.continuous = true;
  listening.interimResults = true;
  listening.onresult = (event) => {
    let unsure = "";

    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const words = result?.[0]?.transcript ?? "";

      if (result?.isFinal) {
        hearing.heard(words);
      } else {
        unsure += words;
      }
    }

    hearing.unsure(unsure.trim());
  };

  // A recognizer fails at most once: it ends after its error.
  listening.addEventListener(
    "error",
    (event) => {
      hearing.failed(event.error);
    },
    { once: true }
  );

  listening.onend = hearing.ended;
  listening.start();

  return listening;
}

/** Dictation: `heard` receives each settled stretch of words. */
export function useDictation(heard: (text: string) => void) {
  const [on, setOn] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const recognition = useRef<Recognition | undefined>(undefined);
  const told = useRef(heard);

  // The latest `heard`, for words that arrive after this render.
  useEffect(() => {
    told.current = heard;
  });

  useEffect(
    () =>
      native?.onHeard((now) => {
        if (now.final) {
          told.current(now.final);
        }

        setInterim(now.interim);

        if (now.state !== "listening") {
          setOn(false);
          setInterim("");
          setError(dictationTrouble(now.error));
        }
      }),
    []
  );

  const startBrowser = useCallback((Made: new () => Recognition) => {
    recognition.current = listen(Made, {
      heard: (words) => {
        told.current(words);
      },
      unsure: setInterim,
      failed: (code) => {
        setError(dictationTrouble(code));
      },
      ended: () => {
        recognition.current = undefined;
        setOn(false);
        setInterim("");
      },
    });
  }, []);

  /** Starts dictation, or stops it, which lets the recognizer finish the words it is on. */
  const toggle = useCallback(() => {
    if (on) {
      if (native) {
        native.stopDictation(false).catch((cause: unknown) => {
          console.warn("stopDictation:", cause);
        });
      } else {
        recognition.current?.stop();
      }

      return;
    }

    setError("");
    setOn(true);

    if (native) {
      const mac = native;

      const start = async () => {
        try {
          const { ok, error: why } = await mac.startDictation();

          if (!ok) {
            setOn(false);
            setError(dictationTrouble(why));
          }
        } catch {
          setOn(false);
        }
      };

      start().catch((cause: unknown) => {
        console.warn("startDictation:", cause);
      });
    } else if (Browser) {
      startBrowser(Browser);
    }
  }, [on, startBrowser]);

  /** Ends dictation at once, dropping the words not yet final: a message was sent. */
  const hush = useCallback(() => {
    if (native) {
      native.stopDictation(true).catch((cause: unknown) => {
        console.warn("stopDictation:", cause);
      });
    } else {
      recognition.current?.abort();
    }

    setOn(false);
    setInterim("");
  }, []);

  return {
    available: native !== undefined || Browser !== undefined,
    on,
    interim,
    error,
    toggle,
    hush,
  };
}
