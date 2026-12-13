"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { buttonClass } from "@/components/ui/button";
import { XIcon } from "@/components/ui/icons";
import { CATEGORIES } from "@/domain/hardware/categories";
import { MAX_COMPARE_ITEMS } from "@/domain/hardware/compare";
import { compareHref, compareStore } from "./compare-store";

/** Floating tray listing products picked for comparison. Hidden on the compare page and builder. */
export function CompareTray() {
  const state = useSyncExternalStore(
    compareStore.subscribe,
    compareStore.getSnapshot,
    compareStore.getServerSnapshot,
  );
  const pathname = usePathname();
  if (!state || state.items.length === 0 || !state.category) return null;
  if (pathname.startsWith("/compare") || pathname.startsWith("/builder")) return null;
  const category = CATEGORIES[state.category];
  const ready = state.items.length >= 2;
  return (
    <div
      role="region"
      aria-label="Comparison selection"
      data-print="hide"
      className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 border-t border-border bg-surface/95 shadow-md backdrop-blur sm:bottom-0"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-6">
        <p className="shrink-0 text-sm font-medium">
          Compare {category.pluralLabel.toLowerCase()}{" "}
          <span className="font-mono text-fg-subtle tabular">
            {state.items.length}/{MAX_COMPARE_ITEMS}
          </span>
        </p>
        <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {state.items.map((item) => (
            <li
              key={item.slug}
              className="flex items-center gap-1 rounded-md bg-surface-3 py-0.5 pr-0.5 pl-2 text-xs"
            >
              <span className="max-w-48 truncate">{item.name}</span>
              <button
                type="button"
                onClick={() => compareStore.remove(item.slug)}
                className="inline-flex size-5 items-center justify-center rounded text-fg-muted hover:bg-surface-2 hover:text-fg"
                aria-label={`Remove ${item.name} from comparison`}
              >
                <XIcon className="size-3" />
              </button>
            </li>
          ))}
        </ul>
        {state.replacedCategory ? (
          <p className="text-xs text-fg-muted" role="status">
            Started a new comparison: only one category can be compared at a time.
          </p>
        ) : null}
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => compareStore.clear()}
            className={buttonClass("ghost", "sm")}
          >
            Clear
          </button>
          {ready ? (
            <Link
              href={compareHref(state.items.map((item) => item.slug))}
              className={buttonClass("primary", "sm")}
            >
              Compare {state.items.length}
            </Link>
          ) : (
            <span
              className={buttonClass("primary", "sm", "pointer-events-none opacity-50")}
              aria-disabled="true"
            >
              Pick one more
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
