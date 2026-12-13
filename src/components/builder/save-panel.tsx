"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { CheckIcon, CopyIcon, ExternalIcon, ShareIcon } from "@/components/ui/icons";
import { ApiError, createBuildRequest, updateBuildRequest } from "./api-client";
import { type DraftState, draftFingerprint, draftStore } from "./draft-store";
import { editUrl, savedBuildsStore, shareUrl } from "./saved-builds-store";

function useSavedRecords() {
  return useSyncExternalStore(
    savedBuildsStore.subscribe,
    savedBuildsStore.getSnapshot,
    savedBuildsStore.getServerSnapshot,
  );
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CopyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <label className="text-xs font-medium text-fg-muted">
        {label}
        <span className="mt-1 flex gap-1.5">
          <input
            readOnly
            value={value}
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg border border-border-strong bg-bg px-2 py-1 font-mono text-xs text-fg"
          />
          <Button
            size="sm"
            onClick={async () => {
              setCopied(await copy(value));
              window.setTimeout(() => setCopied(false), 2000);
            }}
            aria-label={`Copy ${label.toLowerCase()}`}
          >
            {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </span>
      </label>
      {hint ? <p className="mt-1 text-xs text-fg-subtle">{hint}</p> : null}
    </div>
  );
}

/**
 * Save & share without an account (D-018): saving creates a public link; the edit key that allows
 * saving new revisions stays in this browser (and in an optional private edit link).
 */
export function SavePanel({ draft }: { draft: DraftState }) {
  const records = useSavedRecords();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const record = draft.saved && records ? records[draft.saved.slug] : undefined;
  const canEdit = Boolean(draft.saved && record);
  const dirty = !draft.saved || draft.saved.fingerprint !== draftFingerprint(draft);
  const body = {
    title: draft.title,
    items: draft.items.map(({ category, productId, quantity }) => ({
      category,
      productId,
      quantity,
    })),
  };

  const saveNew = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const created = await createBuildRequest(body);
      savedBuildsStore.set(created.slug, {
        token: created.editToken,
        title: draft.title.trim() || "Untitled build",
        revision: created.revision,
        savedAt: new Date().toISOString(),
      });
      draftStore.update((state) => ({
        ...state,
        saved: {
          slug: created.slug,
          revision: created.revision,
          fingerprint: draftFingerprint(state),
        },
      }));
      setShareOpen(true);
      const copied = await copy(shareUrl(created.slug));
      setMessage({
        tone: "ok",
        text: copied
          ? "Saved. Link copied to the clipboard."
          : "Saved. Copy the link below to share it.",
      });
    } catch (error) {
      setMessage({
        tone: "bad",
        text: error instanceof ApiError ? error.message : "Could not save. Check your connection.",
      });
    } finally {
      setBusy(false);
    }
  };

  const saveChanges = async () => {
    if (!draft.saved || !record) return;
    setBusy(true);
    setMessage(null);
    try {
      const updated = await updateBuildRequest(draft.saved.slug, record.token, body);
      savedBuildsStore.set(updated.slug, {
        ...record,
        title: draft.title.trim() || "Untitled build",
        revision: updated.revision,
        savedAt: new Date().toISOString(),
      });
      draftStore.update((state) => ({
        ...state,
        saved: {
          slug: updated.slug,
          revision: updated.revision,
          fingerprint: draftFingerprint(state),
        },
      }));
      setMessage({
        tone: "ok",
        text: `Saved as revision ${updated.revision}. The share link shows the latest revision.`,
      });
    } catch (error) {
      const forbidden = error instanceof ApiError && error.status === 403;
      setMessage({
        tone: "bad",
        text: forbidden
          ? "This browser's edit key does not match the build any more. Use “Save as new” to keep your changes."
          : error instanceof ApiError
            ? error.message
            : "Could not save. Check your connection.",
      });
    } finally {
      setBusy(false);
    }
  };

  const nativeShare = async (slug: string) => {
    try {
      await navigator.share({ title: draft.title || "PC build", url: shareUrl(slug) });
    } catch {
      // Cancelled or unsupported: the copy field remains available.
    }
  };

  const savedList = records
    ? Object.entries(records).sort((a, b) => b[1].savedAt.localeCompare(a[1].savedAt))
    : [];
  const empty = draft.items.length === 0;

  return (
    <section
      aria-label="Save and share"
      className="space-y-3 rounded-xl border border-border bg-surface p-3 shadow-sm"
      data-print="hide"
    >
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && !dirty ? (
          <span className="mr-auto inline-flex items-center gap-1 text-sm text-ok">
            <CheckIcon className="size-4" /> Saved · revision {draft.saved?.revision}
          </span>
        ) : canEdit ? (
          <span className="mr-auto text-sm text-attention">Unsaved changes</span>
        ) : (
          <span className="mr-auto text-sm text-fg-muted">Not saved yet</span>
        )}
        {canEdit && dirty ? (
          <Button variant="primary" size="sm" onClick={saveChanges} disabled={busy || empty}>
            {busy ? "Saving…" : "Save changes"}
          </Button>
        ) : null}
        {!canEdit ? (
          <Button variant="primary" size="sm" onClick={saveNew} disabled={busy || empty}>
            <ShareIcon className="size-4" /> {busy ? "Saving…" : "Save & share"}
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              onClick={() => setShareOpen((open) => !open)}
              aria-expanded={shareOpen}
            >
              <ShareIcon className="size-4" /> Share
            </Button>
            <Button size="sm" variant="ghost" onClick={saveNew} disabled={busy || empty}>
              Save as new
            </Button>
          </>
        )}
      </div>

      {message ? (
        <p
          role={message.tone === "bad" ? "alert" : "status"}
          className={message.tone === "bad" ? "text-sm text-bad" : "text-sm text-ok"}
        >
          {message.text}
        </p>
      ) : null}

      {shareOpen && draft.saved && record ? (
        <div className="space-y-3 border-t border-border pt-3">
          <CopyField
            label="Share link"
            value={shareUrl(draft.saved.slug)}
            hint="Anyone with this link can view the build and open a copy."
          />
          <div className="flex flex-wrap gap-2">
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <Button size="sm" onClick={() => nativeShare(draft.saved!.slug)}>
                <ShareIcon className="size-4" /> Share…
              </Button>
            ) : null}
            <Link
              href={`/b/${draft.saved.slug}`}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-sm font-medium text-accent hover:underline"
            >
              View shared page <ExternalIcon className="size-3.5" />
            </Link>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-xs font-medium text-fg-muted select-none hover:text-fg">
              Private edit link (to edit from another device)
            </summary>
            <div className="mt-2">
              <CopyField
                label="Private edit link"
                value={editUrl(draft.saved.slug, record.token)}
                hint="Anyone with this link can save changes to the build. Keep it private."
              />
            </div>
          </details>
        </div>
      ) : null}

      {savedList.length > 0 ? (
        <details className="border-t border-border pt-2 text-sm">
          <summary className="cursor-pointer text-xs font-medium text-fg-muted select-none hover:text-fg">
            Builds saved in this browser ({savedList.length})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {savedList.map(([slug, entry]) => (
              <li key={slug} className="flex items-center justify-between gap-2">
                <Link href={`/b/${slug}`} className="min-w-0 truncate hover:text-accent">
                  {entry.title || "Untitled build"}
                  <span className="ml-1 font-mono text-xs text-fg-subtle">
                    rev {entry.revision}
                  </span>
                </Link>
                <Link
                  href={`/builder?edit=${slug}`}
                  className="shrink-0 text-xs font-medium text-accent hover:underline"
                >
                  Edit
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
