import { useEffect, useRef } from "react";

/** Only a turn explicitly started with the microphone gets an audible reply. */
export function useVoiceTurn(active = true) {
  const turn = useRef(0);
  const speaking = useRef(false);
  useEffect(
    () => () => {
      turn.current++;
      if (speaking.current) window.speechSynthesis?.cancel();
      speaking.current = false;
    },
    [active],
  );
  return async (request: () => Promise<string | undefined>) => {
    const id = ++turn.current;
    const reply = await request();
    if (!active || id !== turn.current || !reply || !window.speechSynthesis)
      return;
    const speech = new SpeechSynthesisUtterance(reply);
    speech.lang = document.documentElement.lang || "en";
    speaking.current = true;
    speech.onend = speech.onerror = () => {
      speaking.current = false;
    };
    window.speechSynthesis.speak(speech);
  };
}
