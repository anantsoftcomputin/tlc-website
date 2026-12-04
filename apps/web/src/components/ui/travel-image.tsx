"use client";

import Image, { type ImageProps } from "next/image";
import { ImageOff } from "lucide-react";
import { useState } from "react";

/** Supplier URLs load directly: signed/CDN photos need not use Next's optimizer. */
export function TravelImage({
  src,
  fallbackSrc,
  alt,
  ...props
}: Omit<ImageProps, "src" | "onError"> & {
  src?: string | null;
  fallbackSrc?: string;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const [direct, setDirect] = useState<string[]>([]);
  const usable = (value?: string | null) =>
    Boolean(
      value &&
      (/^\/(?!\/)/.test(value) || /^https?:\/\//.test(value)) &&
      !failed.includes(value),
    );
  const source = usable(src)
    ? src!
    : usable(fallbackSrc)
      ? fallbackSrc!
      : undefined;
  if (!source)
    return (
      <div
        className="travel-image-placeholder"
        role="img"
        aria-label="Photo unavailable"
      >
        <ImageOff size={28} aria-hidden="true" />
        <span>Photo unavailable</span>
      </div>
    );
  return (
    <Image
      {...props}
      src={source}
      alt={source === src ? alt : "Travel inspiration"}
      unoptimized={
        /^https?:\/\//.test(source) ||
        direct.includes(source) ||
        props.unoptimized
      }
      onError={() => {
        if (
          source.startsWith("/") &&
          !direct.includes(source) &&
          !props.unoptimized
        )
          setDirect((previous) => [...previous, source]);
        else setFailed((previous) => [...previous, source]);
      }}
    />
  );
}
