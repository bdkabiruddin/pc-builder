import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
      <p className="font-mono text-sm text-fg-subtle">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-fg-muted">
        The page or product you are looking for does not exist or is no longer published.
      </p>
      <div className="mt-6 flex gap-3">
        <ButtonLink href="/components">Browse components</ButtonLink>
        <ButtonLink href="/builder" variant="primary">
          Open the builder
        </ButtonLink>
      </div>
    </div>
  );
}
