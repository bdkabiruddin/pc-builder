import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type Tone = "neutral" | "accent" | "ok" | "limited" | "attention" | "unknown" | "bad";

const tones: Record<Tone, string> = {
  neutral: "bg-surface-3 text-fg-muted border-transparent",
  accent: "bg-accent-soft text-accent border-transparent",
  ok: "bg-ok-soft text-ok border-transparent",
  limited: "bg-limited-soft text-limited border-transparent",
  attention: "bg-attention-soft text-attention border-transparent",
  unknown: "bg-unknown-soft text-unknown border-dashed border-unknown/50",
  bad: "bg-bad-soft text-bad border-transparent",
};

export function Badge({
  tone = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

/** Soft background + foreground pair for icon tiles and highlights. */
export const TONE_SURFACE: Record<Tone, string> = {
  neutral: "bg-surface-3 text-fg-muted",
  accent: "bg-accent-soft text-accent",
  ok: "bg-ok-soft text-ok",
  limited: "bg-limited-soft text-limited",
  attention: "bg-attention-soft text-attention",
  unknown: "bg-unknown-soft text-unknown",
  bad: "bg-bad-soft text-bad",
};

export const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-fg-muted",
  accent: "text-accent",
  ok: "text-ok",
  limited: "text-limited",
  attention: "text-attention",
  unknown: "text-unknown",
  bad: "text-bad",
};
