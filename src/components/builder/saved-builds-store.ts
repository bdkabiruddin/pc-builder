"use client";

import { z } from "zod";

/**
 * Edit keys for builds saved from this browser (no accounts, D-018). Whoever holds a key can save
 * new revisions of that build; the server only stores a hash of it.
 */
export interface SavedBuildRecord {
  readonly token: string;
  readonly title: string;
  readonly revision: number;
  readonly savedAt: string;
}

const STORAGE_KEY = "pcb:saved-builds:v1";
const Stored = z.record(
  z.string().regex(/^[A-Za-z0-9]{10}$/),
  z.object({
    token: z.string().min(20).max(200),
    title: z.string().max(200),
    revision: z.int().min(1),
    savedAt: z.string().max(40),
  }),
);

type Records = Readonly<Record<string, SavedBuildRecord>>;
let state: Records | null = null;
const listeners = new Set<() => void>();

function read(): Records {
  try {
    const parsed = Stored.safeParse(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}"));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function write(next: Records): void {
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: the key lasts for this page only (the private edit link still works).
  }
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY) return;
  state = read();
  for (const listener of listeners) listener();
}

export const savedBuildsStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    if (listeners.size === 1) window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot(): Records {
    state ??= read();
    return state;
  },
  getServerSnapshot(): Records | null {
    return null;
  },
  get(slug: string): SavedBuildRecord | undefined {
    return savedBuildsStore.getSnapshot()[slug];
  },
  set(slug: string, record: SavedBuildRecord): void {
    write({ ...savedBuildsStore.getSnapshot(), [slug]: record });
  },
  remove(slug: string): void {
    const { [slug]: _removed, ...rest } = savedBuildsStore.getSnapshot();
    write(rest);
  },
};

export function shareUrl(slug: string): string {
  return `${window.location.origin}/b/${slug}`;
}

/** Private edit link: the key travels in the URL fragment, which browsers never send to servers. */
export function editUrl(slug: string, token: string): string {
  return `${window.location.origin}/builder?edit=${slug}#key=${encodeURIComponent(token)}`;
}
