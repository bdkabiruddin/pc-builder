"use client";

import { useState } from "react";
import { ChipIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

const SIZES = {
  xs: "size-10",
  sm: "size-16",
  md: "size-20",
  lg: "size-40 sm:size-56",
} as const;

/**
 * A product photo, shown from the manufacturer's official page (D-023): never copied or re-served
 * by us. No referrer is sent; a neutral placeholder replaces images that are missing or fail.
 */
export function ProductImage({
  src,
  alt,
  size = "sm",
  className,
}: {
  src: string | null | undefined;
  alt: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const box = cn(
    "flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white",
    SIZES[size],
    className,
  );
  if (!src || failed) {
    return (
      <span className={cn(box, "bg-surface-2")} aria-hidden>
        <ChipIcon className="size-1/2 text-fg-subtle" />
      </span>
    );
  }
  return (
    <span className={box}>
      {/* eslint-disable-next-line @next/next/no-img-element -- hotlinked official image, deliberately not proxied */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="size-full object-contain p-1"
      />
    </span>
  );
}
