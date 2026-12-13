import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 whitespace-nowrap";
const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover shadow-sm",
  secondary: "border border-border-strong bg-surface text-fg hover:bg-surface-2 shadow-sm",
  ghost: "text-fg-muted hover:bg-surface-2 hover:text-fg",
  danger: "text-bad hover:bg-bad-soft",
};
// Touch screens get taller targets (40–44 px); mouse users keep the compact sizes.
const sizes: Record<Size, string> = {
  sm: "h-8 px-2.5 text-sm pointer-coarse:h-10 pointer-coarse:px-3",
  md: "h-9 px-3.5 text-sm pointer-coarse:h-11",
  lg: "h-11 px-5 text-base pointer-coarse:h-12",
};

export function buttonClass(
  variant: Variant = "secondary",
  size: Size = "md",
  className?: string,
): string {
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
