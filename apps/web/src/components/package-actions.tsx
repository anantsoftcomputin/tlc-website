"use client";
import { useEffect, useState } from "react";
import { Check, Heart, Share2 } from "lucide-react";
import { savedEvent } from "./mobile-bottom-nav";
export function PackageActions({
  slug,
  title,
}: {
  slug: string;
  title: string;
}) {
  const [saved, setSaved] = useState(false),
    [copied, setCopied] = useState(false),
    [error, setError] = useState("");
  function stored(): string[] {
    try {
      const value = JSON.parse(localStorage.getItem("tlc-saved") || "[]");
      return Array.isArray(value)
        ? value.filter((s): s is string => typeof s === "string")
        : [];
    } catch {
      return [];
    }
  }
  useEffect(() => {
    const update = () => setSaved(stored().includes(slug));
    update();
    window.addEventListener(savedEvent, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(savedEvent, update);
      window.removeEventListener("storage", update);
    };
  }, [slug]);
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title, url: location.href });
      else {
        await navigator.clipboard.writeText(location.href);
        setCopied(true);
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError"))
        setError(
          "Could not share. You can copy the address from your browser.",
        );
    }
  }
  return (
    <>
      <button onClick={() => void share()}>
        {copied ? <Check /> : <Share2 />}
        {copied ? "Copied" : "Share"}
      </button>
      <button
        aria-pressed={saved}
        onClick={() => {
          const entries = stored(),
            next = saved
              ? entries.filter((s) => s !== slug)
              : [...entries, slug];
          try {
            localStorage.setItem("tlc-saved", JSON.stringify(next));
            setSaved(!saved);
            window.dispatchEvent(new Event(savedEvent));
          } catch {
            setError(
              "Device storage is unavailable. Try again after freeing some space.",
            );
          }
        }}
      >
        <Heart fill={saved ? "currentColor" : "none"} />
        {saved ? "Saved" : "Save"}
      </button>
      {error && <small role="status">{error}</small>}
    </>
  );
}
