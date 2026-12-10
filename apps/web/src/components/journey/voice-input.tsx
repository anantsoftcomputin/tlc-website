"use client";
import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  onresult:
    | ((event: {
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
function recognizer() {
  const browser = window as Window & {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}
export function VoiceInput({
  disabled,
  onSend,
}: {
  disabled: boolean;
  onSend: (text: string) => void;
}) {
  const session = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  function cancel() {
    const current = session.current;
    session.current = null;
    current?.abort();
  }
  useEffect(() => {
    if (disabled) {
      cancel();
      setListening(false);
    }
    return cancel;
  }, [disabled]);
  function start() {
    if (session.current) {
      cancel();
      setListening(false);
      setNotice("");
      return;
    }
    const Recognizer = recognizer();
    if (!Recognizer) {
      setNotice(
        "Voice input is unavailable in this browser. Type your reply or use keyboard dictation.",
      );
      return;
    }
    window.speechSynthesis?.cancel();
    const current = new Recognizer();
    current.lang = navigator.language || "en-IN";
    session.current = current;
    setListening(true);
    setNotice("Listening… Pause to send, or tap stop to cancel.");
    current.onresult = ({ results }) => {
      if (session.current !== current) return;
      const words = Array.from(results)
        .filter((item) => item.isFinal)
        .map((item) => item[0].transcript)
        .join(" ")
        .trim();
      if (!words) return;
      cancel();
      setListening(false);
      setNotice("");
      onSend(words);
    };
    current.onerror = ({ error }) => {
      if (session.current !== current) return;
      session.current = null;
      setListening(false);
      setNotice(
        error === "not-allowed"
          ? "Allow microphone access to speak, or type your reply."
          : "Voice input stopped. Try again or type your reply.",
      );
    };
    current.onend = () => {
      if (session.current !== current) return;
      session.current = null;
      setListening(false);
      setNotice("No speech received. Tap the microphone to try again.");
    };
    try {
      current.start();
    } catch {
      session.current = null;
      setListening(false);
      setNotice("Microphone unavailable. Try again or type your reply.");
    }
  }
  return (
    <>
      <button
        className="tara-mic"
        type="button"
        disabled={disabled}
        aria-pressed={listening}
        aria-label={listening ? "Cancel voice input" : "Speak to Tara"}
        onClick={start}
      >
        {listening ? <Square size={17} /> : <Mic size={19} />}
      </button>
      {notice && (
        <small className="tara-voice-notice" role="status">
          {notice}
        </small>
      )}
    </>
  );
}
