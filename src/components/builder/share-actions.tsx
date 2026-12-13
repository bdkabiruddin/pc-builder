"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { CheckIcon, CopyIcon, PrinterIcon, ShareIcon } from "@/components/ui/icons";
import { savedBuildsStore } from "./saved-builds-store";

/** Actions on a shared build page: copy/share the link, open a copy, edit (only with the key). */
export function ShareActions({
  slug,
  title,
  copyHref,
}: {
  slug: string;
  title: string;
  copyHref: string;
}) {
  const records = useSyncExternalStore(
    savedBuildsStore.subscribe,
    savedBuildsStore.getSnapshot,
    savedBuildsStore.getServerSnapshot,
  );
  const [copied, setCopied] = useState(false);
  const canEdit = Boolean(records?.[slug]);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="flex flex-wrap gap-2" data-print="hide">
      <Button
        variant="primary"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(
              window.location.href.split("#")[0] ?? window.location.href,
            );
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
        {copied ? "Link copied" : "Copy link"}
      </Button>
      {records !== null && canShare ? (
        <Button
          size="sm"
          onClick={async () => {
            try {
              await navigator.share({ title, url: window.location.href });
            } catch {
              // Cancelled.
            }
          }}
        >
          <ShareIcon className="size-4" /> Share…
        </Button>
      ) : null}
      {canEdit ? (
        <Link href={`/builder?edit=${slug}`} className={buttonClass("secondary", "sm")}>
          Edit this build
        </Link>
      ) : null}
      <Link href={copyHref} className={buttonClass("secondary", "sm")}>
        Open a copy in the builder
      </Link>
      <Button size="sm" variant="ghost" onClick={() => window.print()}>
        <PrinterIcon className="size-4" /> Print
      </Button>
    </div>
  );
}
