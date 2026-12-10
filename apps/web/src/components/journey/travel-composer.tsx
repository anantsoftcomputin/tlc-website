"use client";
import { useEffect, useRef, type RefObject } from "react";
import { VoiceInput } from "./voice-input";
import { ArrowUp, LoaderCircle } from "lucide-react";

/** One input geometry and keyboard contract for both Tara entry points. */
export function TravelComposer({
  value,
  onChange,
  onSend,
  onVoiceSend,
  busy = false,
  disabled = false,
  placeholder,
  sendLabel,
  submitText,
  className = "",
  textareaRef,
  active = true,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: (value: string) => void;
  onVoiceSend?: (value: string) => void;
  busy?: boolean;
  disabled?: boolean;
  placeholder: string;
  sendLabel: string;
  submitText?: string;
  className?: string;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  active?: boolean;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const ref = textareaRef || field;
  useEffect(() => {
    if (!ref.current) return;
    ref.current.style.height = "auto";
    ref.current.style.height = `${Math.min(ref.current.scrollHeight, 160)}px`;
  }, [value, active, ref]);
  const canSend = !busy && !disabled && Boolean(value.trim());
  return (
    <form
      className={`travel-composer ${className}`}
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSend(value);
      }}
    >
      <textarea
        ref={ref}
        aria-label="Message Tara"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={2000}
        rows={1}
        placeholder={placeholder}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            if (canSend) onSend(value);
          }
        }}
      />
      {onVoiceSend && (
        <VoiceInput
          key={String(active)}
          disabled={busy || disabled}
          onSend={(words) => {
            const message = [value.trim(), words].filter(Boolean).join(" ");
            if (message.length <= 2000) onVoiceSend(message);
            else onChange(message.slice(0, 2000));
          }}
        />
      )}
      <button type="submit" aria-label={sendLabel} disabled={!canSend}>
        {submitText && <span>{submitText}</span>}
        {busy ? (
          <LoaderCircle className="spin" size={19} />
        ) : (
          <ArrowUp size={19} />
        )}
      </button>
    </form>
  );
}
