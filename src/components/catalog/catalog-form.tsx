"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { cn } from "@/lib/cn";
import { formParams } from "./filter-panel";

/**
 * GET form for catalog listings. Without JavaScript it submits natively. With JavaScript it
 * applies changes immediately (text and number inputs after a short pause), drops empty and
 * default parameters from the URL, and navigates client-side.
 */

interface CatalogFormContextValue {
  readonly filtersOpen: boolean;
  readonly toggleFilters: () => void;
  readonly pending: boolean;
}

const CatalogFormContext = createContext<CatalogFormContextValue>({
  filtersOpen: false,
  toggleFilters: () => undefined,
  pending: false,
});

export function useCatalogForm(): CatalogFormContextValue {
  return useContext(CatalogFormContext);
}

const DEBOUNCE_MS = 600;
let focusToRestore: string | null = null;

export function CatalogForm({
  action,
  resetKey,
  defaults,
  children,
  className,
}: {
  action: string;
  /** Changes on every navigation (e.g. the query string): the form's inputs are re-created from the new URL. */
  resetKey: string;
  /** Parameter values that are the default and should not appear in the URL. */
  defaults: Readonly<Record<string, string>>;
  children: ReactNode;
  className?: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  // The form is remounted after each navigation (keyed by the URL); return focus to the control
  // the user was operating so keyboard users keep their place.
  useEffect(() => {
    if (!focusToRestore) return;
    const element = document.getElementById(focusToRestore);
    focusToRestore = null;
    if (element instanceof HTMLElement) element.focus({ preventScroll: true });
  }, [resetKey]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const navigate = () => {
    const form = formRef.current;
    if (!form) return;
    const params = new URLSearchParams();
    for (const [key, value] of formParams(form)) {
      if (defaults[key] === value) continue;
      params.append(key, value);
    }
    const active = document.activeElement;
    focusToRestore = active instanceof HTMLElement && active.id ? active.id : null;
    const query = params.toString();
    startTransition(() => router.push(query ? `${action}?${query}` : action, { scroll: false }));
  };

  return (
    <CatalogFormContext.Provider
      value={{ filtersOpen, toggleFilters: () => setFiltersOpen((open) => !open), pending }}
    >
      <form
        key={resetKey}
        ref={formRef}
        action={action}
        method="get"
        role="search"
        aria-busy={pending}
        className={cn(className)}
        onSubmit={(event) => {
          event.preventDefault();
          window.clearTimeout(timer.current);
          navigate();
        }}
        onChange={(event) => {
          const target: EventTarget = event.target;
          window.clearTimeout(timer.current);
          const typed =
            target instanceof HTMLInputElement &&
            (target.type === "number" || target.type === "search" || target.type === "text");
          if (typed) timer.current = window.setTimeout(navigate, DEBOUNCE_MS);
          else navigate();
        }}
      >
        {children}
      </form>
    </CatalogFormContext.Provider>
  );
}

/** Sidebar that is always visible on large screens and toggled on small ones. */
export function FilterSidebar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { filtersOpen } = useCatalogForm();
  return (
    <aside
      aria-label="Filters"
      className={cn(filtersOpen ? "block" : "hidden", "lg:block", className)}
    >
      {children}
    </aside>
  );
}

export function FiltersToggle({ activeCount }: { activeCount: number }) {
  const { filtersOpen, toggleFilters } = useCatalogForm();
  return (
    <button
      type="button"
      onClick={toggleFilters}
      aria-expanded={filtersOpen}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium shadow-sm lg:hidden"
    >
      Filters{activeCount > 0 ? ` (${activeCount})` : ""}
    </button>
  );
}

export function PendingIndicator() {
  const { pending } = useCatalogForm();
  return pending ? (
    <span className="text-xs text-fg-subtle" role="status">
      Updating…
    </span>
  ) : null;
}
