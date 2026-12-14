import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-border" data-print="hide">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-8 text-sm text-fg-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          Specifications show their source and verification state. Unverified data is labelled as
          such.{" "}
          <Link
            href="/methodology"
            className="font-medium text-fg underline-offset-4 hover:underline"
          >
            How we check compatibility
          </Link>
        </p>
        <p className="text-fg-subtle">
          <Link
            href="/open-data"
            className="font-medium text-fg underline-offset-4 hover:underline"
          >
            Open data
          </Link>{" "}
          (CC BY-SA 4.0) · Code MIT licensed · Prices are references, not offers, unless marked
          live.
        </p>
      </div>
    </footer>
  );
}
