"use client";

import { z } from "zod";
import { CATEGORIES, CATEGORY_CODES, type CategoryCode } from "@/domain/hardware/categories";
import { type CurrencyCode, CurrencyCodeSchema } from "@/domain/pricing/money";

/**
 * Client-side store for the anonymous draft build, persisted to localStorage and synchronised
 * across tabs. Used through useSyncExternalStore (no setState-in-effect loading).
 */
export interface DraftItem {
  readonly category: CategoryCode;
  readonly productId: string;
  readonly quantity: number;
  /** Display cache so the slot renders before the evaluation response arrives. */
  readonly name?: string;
  readonly manufacturer?: string;
  readonly slug?: string;
}

/** Link between the draft and a saved build (set when saved or opened for editing). */
export interface SavedLink {
  readonly slug: string;
  readonly revision: number;
  /** Fingerprint of title + items at the last save, to detect unsaved changes. */
  readonly fingerprint: string;
}

export interface DraftState {
  readonly items: readonly DraftItem[];
  readonly currency: CurrencyCode | null;
  readonly title: string;
  readonly saved: SavedLink | null;
}

const STORAGE_KEY = "pcb:draft:v1";

const Stored = z.object({
  items: z
    .array(
      z.object({
        category: z.enum(CATEGORY_CODES),
        productId: z.uuid(),
        quantity: z.int().min(1).max(16),
        name: z.string().max(300).optional(),
        manufacturer: z.string().max(120).optional(),
        slug: z.string().max(160).optional(),
      }),
    )
    .max(64),
  currency: CurrencyCodeSchema.nullable().default(null),
  title: z.string().max(200).default(""),
  saved: z
    .object({
      slug: z.string().regex(/^[A-Za-z0-9]{10}$/),
      revision: z.int().min(1),
      fingerprint: z.string().max(20_000),
    })
    .nullable()
    .default(null),
});

const EMPTY: DraftState = { items: [], currency: null, title: "", saved: null };

/** Stable fingerprint of what a save stores (title + items), independent of display caches. */
export function draftFingerprint(draft: Pick<DraftState, "items" | "title">): string {
  return JSON.stringify([
    draft.title.trim(),
    draft.items.map((item) => [item.category, item.productId, item.quantity]),
  ]);
}
let state: DraftState | null = null;
const listeners = new Set<() => void>();

function read(): DraftState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = Stored.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

function persist(next: DraftState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or unavailable: the draft still works for this session.
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key === STORAGE_KEY) {
    state = read();
    emit();
  }
}

export const draftStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    if (listeners.size === 1) window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot(): DraftState {
    state ??= read();
    return state;
  },
  getServerSnapshot(): DraftState | null {
    return null;
  },
  update(change: (current: DraftState) => DraftState): void {
    const previous = draftStore.getSnapshot();
    const next = change(previous);
    if (next === previous) return;
    state = next;
    persist(next);
    emit();
  },
};

/** Adds a product: replaces the existing one for single-item categories, else appends. */
export function addItem(current: DraftState, item: DraftItem): DraftState {
  const rules = CATEGORIES[item.category].slot;
  const existingIndex = current.items.findIndex(
    (entry) => entry.category === item.category && entry.productId === item.productId,
  );
  if (existingIndex >= 0) {
    const existing = current.items[existingIndex];
    if (rules.maxQuantity === 1 || !existing || existing.quantity >= rules.maxQuantity)
      return current;
    return {
      ...current,
      items: current.items.map((entry, index) =>
        index === existingIndex
          ? { ...entry, quantity: Math.min(rules.maxQuantity, entry.quantity + 1) }
          : entry,
      ),
    };
  }
  const sameCategory = current.items.filter((entry) => entry.category === item.category);
  if (rules.maxItems === 1 && sameCategory.length > 0) {
    return {
      ...current,
      items: current.items.map((entry) => (entry.category === item.category ? item : entry)),
    };
  }
  if (sameCategory.length >= rules.maxItems) return current;
  return { ...current, items: [...current.items, item] };
}

export function replaceItem(current: DraftState, index: number, item: DraftItem): DraftState {
  return {
    ...current,
    items: current.items.map((entry, position) => (position === index ? item : entry)),
  };
}

export function removeItem(current: DraftState, index: number): DraftState {
  return { ...current, items: current.items.filter((_, position) => position !== index) };
}

export function setQuantity(current: DraftState, index: number, quantity: number): DraftState {
  return {
    ...current,
    items: current.items.map((entry, position) =>
      position === index
        ? {
            ...entry,
            quantity: Math.max(1, Math.min(CATEGORIES[entry.category].slot.maxQuantity, quantity)),
          }
        : entry,
    ),
  };
}
