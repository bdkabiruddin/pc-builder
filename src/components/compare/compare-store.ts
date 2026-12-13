"use client";

import { z } from "zod";
import { CATEGORY_CODES, type CategoryCode } from "@/domain/hardware/categories";
import { MAX_COMPARE_ITEMS } from "@/domain/hardware/compare";

/** Products picked for comparison (one category at a time), persisted in localStorage. */
export interface CompareItem {
  readonly slug: string;
  readonly name: string;
  readonly manufacturer: string;
}

export interface CompareState {
  readonly category: CategoryCode | null;
  readonly items: readonly CompareItem[];
  /** Set when adding a product from another category replaced the previous selection. */
  readonly replacedCategory: CategoryCode | null;
}

const STORAGE_KEY = "pcb:compare:v1";
const EMPTY: CompareState = { category: null, items: [], replacedCategory: null };

const Stored = z.object({
  category: z.enum(CATEGORY_CODES).nullable(),
  items: z
    .array(
      z.object({
        slug: z.string().regex(/^[a-z0-9-]{1,128}$/),
        name: z.string().max(300),
        manufacturer: z.string().max(120),
      }),
    )
    .max(MAX_COMPARE_ITEMS),
});

let state: CompareState | null = null;
const listeners = new Set<() => void>();

function read(): CompareState {
  try {
    const parsed = Stored.safeParse(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null"));
    return parsed.success ? { ...parsed.data, replacedCategory: null } : EMPTY;
  } catch {
    return EMPTY;
  }
}

function write(next: CompareState): void {
  state = next;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ category: next.category, items: next.items }),
    );
  } catch {
    // Storage unavailable: selection lasts for this page.
  }
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY) return;
  state = read();
  for (const listener of listeners) listener();
}

export const compareStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    if (listeners.size === 1) window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot(): CompareState {
    state ??= read();
    return state;
  },
  getServerSnapshot(): CompareState | null {
    return null;
  },
  toggle(category: CategoryCode, item: CompareItem): void {
    const current = compareStore.getSnapshot();
    if (current.category !== category) {
      write({
        category,
        items: [item],
        replacedCategory: current.items.length > 0 ? current.category : null,
      });
      return;
    }
    if (current.items.some((entry) => entry.slug === item.slug)) {
      const items = current.items.filter((entry) => entry.slug !== item.slug);
      write({ category: items.length > 0 ? category : null, items, replacedCategory: null });
      return;
    }
    if (current.items.length >= MAX_COMPARE_ITEMS) return;
    write({ category, items: [...current.items, item], replacedCategory: null });
  },
  remove(slug: string): void {
    const current = compareStore.getSnapshot();
    const items = current.items.filter((entry) => entry.slug !== slug);
    write({ category: items.length > 0 ? current.category : null, items, replacedCategory: null });
  },
  clear(): void {
    write(EMPTY);
  },
};

export function compareHref(slugs: readonly string[]): string {
  const params = new URLSearchParams();
  for (const slug of slugs) params.append("p", slug);
  return `/compare?${params.toString()}`;
}
