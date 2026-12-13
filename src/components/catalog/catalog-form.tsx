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
import { XIcon } from "@/components/ui/icons";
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

const FILTERS_CLOSE_ID = "filters-close";
const FILTERS_TOGGLE_ID = "filters-toggle";

/**
 * Filters: a sidebar on large screens; on smaller screens a full-screen sheet opened by
 * FiltersToggle, with the results count and a button back to the results. Filters apply as they
 * change, so closing the sheet shows the updated list.
 */
export function FilterSidebar({
  children,
  className,
  contentClassName,
  resultCount,
}: {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  resultCount?: number;
}) {
  const { filtersOpen, toggleFilters, pending } = useCatalogForm();

  useEffect(() => {
    if (!filtersOpen || window.matchMedia("(min-width: 1024px)").matches) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden"; // the page behind the sheet must not scroll
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") toggleFilters();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [filtersOpen, toggleFilters]);

  return (
    <aside
      aria-label="Filters"
      className={cn(
        filtersOpen
          ? "max-lg:fixed max-lg:inset-0 max-lg:z-50 max-lg:flex max-lg:flex-col max-lg:bg-bg"
          : "hidden",
        "lg:block",
        className,
      )}
    >
      {filtersOpen ? (
        <div className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2 lg:hidden">
          <h2 className="text-base font-semibold">Filters</h2>
          <button
            id={FILTERS_CLOSE_ID}
            type="button"
            onClick={() => {
              toggleFilters();
              requestAnimationFrame(() => document.getElementById(FILTERS_TOGGLE_ID)?.focus());
            }}
            aria-label="Close filters"
            className="inline-flex size-10 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-2 hover:text-fg"
          >
            <XIcon className="size-5" />
          </button>
        </div>
      ) : null}
      <div
        className={cn(
          filtersOpen &&
            "max-lg:flex-1 max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:p-4",
          contentClassName,
        )}
      >
        {children}
      </div>
      {filtersOpen ? (
        <div className="border-t border-border bg-surface p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
          <button
            type="button"
            onClick={() => {
              toggleFilters();
              requestAnimationFrame(() => document.getElementById(FILTERS_TOGGLE_ID)?.focus());
            }}
            className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-accent font-medium text-accent-fg shadow-sm hover:bg-accent-hover"
          >
            {pending
              ? "Updating…"
              : resultCount === undefined
                ? "Show results"
                : `Show ${resultCount} ${resultCount === 1 ? "result" : "results"}`}
          </button>
        </div>
      ) : null}
    </aside>
  );
}

export function FiltersToggle({ activeCount }: { activeCount: number }) {
  const { filtersOpen, toggleFilters } = useCatalogForm();
  return (
    <button
      id={FILTERS_TOGGLE_ID}
      type="button"
      onClick={() => {
        toggleFilters();
        if (!filtersOpen) {
          requestAnimationFrame(() => document.getElementById(FILTERS_CLOSE_ID)?.focus());
        }
      }}
      aria-expanded={filtersOpen}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium shadow-sm pointer-coarse:h-10 lg:hidden"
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
