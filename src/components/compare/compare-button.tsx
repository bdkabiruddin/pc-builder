"use client";

import { useSyncExternalStore } from "react";
import { CheckIcon, PlusIcon } from "@/components/ui/icons";
import type { CategoryCode } from "@/domain/hardware/categories";
import { MAX_COMPARE_ITEMS } from "@/domain/hardware/compare";
import { cn } from "@/lib/cn";
import { type CompareItem, compareStore } from "./compare-store";

export function CompareButton({
  category,
  item,
  className,
}: {
  category: CategoryCode;
  item: CompareItem;
  className?: string;
}) {
  const state = useSyncExternalStore(
    compareStore.subscribe,
    compareStore.getSnapshot,
    compareStore.getServerSnapshot,
  );
  const selected =
    state?.category === category && state.items.some((entry) => entry.slug === item.slug);
  const full = state?.category === category && state.items.length >= MAX_COMPARE_ITEMS && !selected;
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={full || state === null}
      title={full ? `You can compare up to ${MAX_COMPARE_ITEMS} products` : undefined}
      onClick={() => compareStore.toggle(category, item)}
      className={cn(
        "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50",
        selected
          ? "border-accent bg-accent-soft text-accent"
          : "border-border-strong bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg",
        className,
      )}
    >
      {selected ? <CheckIcon className="size-3.5" /> : <PlusIcon className="size-3.5" />}
      {selected ? "Comparing" : "Compare"}
    </button>
  );
}
