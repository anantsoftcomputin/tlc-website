"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import type { JourneyPlan } from "@tlc/shared";
import { JourneyDocument } from "./journey-document";

export function JourneyExportDialog({
  plan,
  names,
  coverImage,
  onClose,
}: {
  plan: JourneyPlan;
  names: Record<string, string>;
  coverImage?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const siblings = [...document.body.children]
      .filter(
        (element): element is HTMLElement =>
          element instanceof HTMLElement && element !== dialog.current,
      )
      .map((element) => ({ element, inert: element.inert }));
    siblings.forEach(({ element }) => {
      element.inert = true;
    });
    document.body.style.overflow = "hidden";
    close.current?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const controls = [
          ...(dialog.current?.querySelectorAll<HTMLElement>(
            "a[href], button:not([disabled])",
          ) || []),
        ];
        const first = controls[0];
        const last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.body.style.overflow = overflow;
      siblings.forEach(({ element, inert }) => {
        element.inert = inert;
      });
      document.removeEventListener("keydown", keyboard);
      previous?.focus();
    };
  }, [onClose]);
  async function print() {
    setPrinting(true);
    try {
      await document.fonts.ready;
      await Promise.all(
        [...dialog.current!.querySelectorAll("img")].map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener("load", () => resolve(), { once: true });
                img.addEventListener("error", () => resolve(), { once: true });
                setTimeout(resolve, 4000);
              }),
        ),
      );
      const previous = document.title;
      document.title = `${plan.title} — TLC Holidays`;
      try {
        window.print();
      } finally {
        document.title = previous;
      }
    } finally {
      setPrinting(false);
    }
  }
  return createPortal(
    <div
      ref={dialog}
      className="itinerary-export"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-title"
    >
      <header className="export-toolbar">
        <div>
          <b id="export-title">Your TLC travel proposal</b>
          <span>
            Choose “Save as PDF” in the print window. For a clean document, turn
            off browser headers and footers.
          </span>
        </div>
        <button
          className="button primary"
          disabled={printing}
          onClick={() => void print()}
        >
          <Download size={18} />
          {printing ? "Preparing document…" : "Save as PDF"}
        </button>
        <button
          ref={close}
          className="export-close"
          onClick={onClose}
          aria-label="Close PDF preview"
        >
          <X />
        </button>
      </header>
      <div className="export-paper">
        <JourneyDocument plan={plan} names={names} coverImage={coverImage} />
      </div>
    </div>,
    document.body,
  );
}
