// Dictation into the composer. In the Mac app, Apple's recognizer on the Mac listens (the Swift helper, through
// desktop/main.ts); in a browser, the browser's own speech recognition, where it has one. The words it is still unsure
// of show above the field until they are final, and join the draft as they settle.
import { useCallback, useEffect, useRef, useState } from "react";
import { native } from "./native.ts";

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

const Browser = (Reflect.get(globalThis, "SpeechRecognition") ?? Reflect.get(globalThis, "webkitSpeechRecognition")) as
  | (new () => Recognition)
  | undefined;

/** Why dictation stopped or did not start; "" for none worth saying (the person stopped it, or it heard nothing). */
export function dictationTrouble(code: string) {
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

/** Dictation: `heard` receives each settled stretch of words. */
export function useDictation(heard: (text: string) => void) {
  const [on, setOn] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const recognition = useRef<Recognition | undefined>(undefined);
  const told = useRef(heard);

  told.current = heard;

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
    const listening = new Made();

    listening.continuous = true;
    listening.interimResults = true;
    listening.onresult = (event) => {
      let unsure = "";

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const words = result?.[0]?.transcript ?? "";

        if (result?.isFinal) {
          told.current(words);
        } else {
          unsure += words;
        }
      }
      setInterim(unsure.trim());
    };
    listening.onerror = (event) => {
      setError(dictationTrouble(event.error));
    };
    listening.onend = () => {
      recognition.current = undefined;
      setOn(false);
      setInterim("");
    };
    recognition.current = listening;
    listening.start();
  }, []);

  /** Starts dictation, or stops it, which lets the recognizer finish the words it is on. */
  const toggle = useCallback(() => {
    if (on) {
      if (native) {
        void native.stopDictation(false);
      } else {
        recognition.current?.stop();
      }

      return;
    }

    setError("");
    setOn(true);
    if (native) {
      native.startDictation().then(
        ({ ok, error: why }) => {
          if (!ok) {
            setOn(false);
            setError(dictationTrouble(why));
          }
        },
        () => {
          setOn(false);
        }
      );
    } else if (Browser) {
      startBrowser(Browser);
    }
  }, [on, startBrowser]);

  /** Ends dictation at once, dropping the words not yet final: a message was sent. */
  const hush = useCallback(() => {
    if (native) {
      void native.stopDictation(true);
    } else {
      recognition.current?.abort();
    }
    setOn(false);
    setInterim("");
  }, []);

  return { available: native !== undefined || Browser !== undefined, on, interim, error, toggle, hush };
}
