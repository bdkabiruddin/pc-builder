"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { PrinterIcon, TrashIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { isCategoryCode } from "@/domain/hardware/categories";
import type { RegionCode } from "@/domain/pricing/regions";
import { useCountry } from "@/components/layout/country-store";
import type { DraftEvaluationJson } from "@/lib/contracts";
import { decodeDraft } from "@/lib/share-link";
import {
  ApiError,
  evaluateBuildRequest,
  getBuildRequest,
  type SavedBuildResponse,
} from "./api-client";
import { ComponentPicker, type PickerRequest } from "./component-picker";
import {
  addItem,
  type DraftItem,
  type DraftState,
  draftFingerprint,
  draftStore,
  removeItem,
  replaceItem,
  setQuantity,
} from "./draft-store";
import { FindingsPanel } from "./findings-panel";
import { SavePanel } from "./save-panel";
import { savedBuildsStore } from "./saved-builds-store";
import { SlotList } from "./slot-list";
import { PriceByStore } from "@/components/pricing/price-by-store";
import { MobileBuildBar } from "./mobile-build-bar";
import { SummaryPanel } from "./summary-panel";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseAddParam(value: string | null): DraftItem | null {
  if (!value) return null;
  const [category, productId] = value.split(":");
  if (!category || !productId || !isCategoryCode(category) || !UUID.test(productId)) return null;
  return { category, productId, quantity: 1 };
}

/** Loads a saved build into the draft; linked for saving only when this browser holds its edit key. */
function loadSavedBuild(
  state: DraftState,
  build: SavedBuildResponse,
  editable: boolean,
): DraftState {
  const items: DraftItem[] = build.items
    .map((item) => ({ ...item, category: item.category as DraftItem["category"] }))
    .filter((item) => isCategoryCode(item.category));
  const title = editable ? build.title : `Copy of ${build.title}`.slice(0, 120);
  return {
    ...state,
    items,
    title,
    saved: editable
      ? {
          slug: build.slug,
          revision: build.latestRevision,
          fingerprint: draftFingerprint({ title, items }),
        }
      : null,
  };
}

interface EvaluationState {
  readonly key: string;
  readonly data: DraftEvaluationJson | null;
  readonly error: ApiError | null;
}

export function BuilderWorkspace({ defaultRegion }: { defaultRegion: RegionCode }) {
  const draft = useSyncExternalStore(
    draftStore.subscribe,
    draftStore.getSnapshot,
    draftStore.getServerSnapshot,
  );
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  const [evaluation, setEvaluation] = useState<EvaluationState | null>(null);
  const [pendingEdit, setPendingEdit] = useState<{
    build: SavedBuildResponse;
    editable: boolean;
  } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  // Prices follow the visitor's country; a currency picked in the summary overrides it until the
  // country changes again.
  const country = useCountry(defaultRegion);
  const currency = draft?.currency ?? country.currency;
  const previousCountry = useRef(country.code);
  useEffect(() => {
    if (previousCountry.current === country.code) return;
    previousCountry.current = country.code;
    if (draftStore.getSnapshot().currency !== null) {
      draftStore.update((state) => ({ ...state, currency: null }));
    }
  }, [country.code]);
  const items = useMemo(() => draft?.items ?? [], [draft]);
  const requestBody = useMemo(
    () => ({
      items: items.map(({ category, productId, quantity }) => ({ category, productId, quantity })),
      currency,
      region: country.code,
    }),
    [items, currency, country.code],
  );
  const requestKey = JSON.stringify(requestBody);

  // Incoming links: ?add=<category>:<productId> from catalog pages, ?b=<draft> from share links.
  const addParam = searchParams.get("add");
  const sharedParam = searchParams.get("b");
  const shared = useMemo(() => (sharedParam ? decodeDraft(sharedParam) : null), [sharedParam]);
  const sharedInvalid = sharedParam !== null && shared === null;

  // URL actions must run exactly once per distinct parameter value: the store update below changes
  // `draft`, and the URL is only cleaned up asynchronously by router.replace().
  const hydrated = draft !== null;
  const handledAdd = useRef<string | null>(null);
  const handledShare = useRef<string | null>(null);

  useEffect(() => {
    if (!hydrated || addParam === null || handledAdd.current === addParam) return;
    handledAdd.current = addParam;
    const item = parseAddParam(addParam);
    if (item) draftStore.update((current) => addItem(current, item));
    router.replace(pathname, { scroll: false });
  }, [addParam, hydrated, pathname, router]);

  useEffect(() => {
    if (!hydrated || !shared || !sharedParam || handledShare.current === sharedParam) return;
    if (draftStore.getSnapshot().items.length > 0) return; // ask first (banner below)
    handledShare.current = sharedParam;
    draftStore.update((current) => ({ ...current, items: shared }));
    router.replace(pathname, { scroll: false });
  }, [hydrated, shared, sharedParam, pathname, router]);

  // Private edit links: /builder?edit=<slug>#key=<token> (the key never reaches the server in the URL).
  const editParam = searchParams.get("edit");
  const handledEdit = useRef<string | null>(null);
  useEffect(() => {
    if (!hydrated || !editParam || handledEdit.current === editParam) return;
    handledEdit.current = editParam;
    const keyMatch = /(?:^#|&)key=([^&]+)/.exec(window.location.hash);
    const keyFromLink = keyMatch?.[1] ? decodeURIComponent(keyMatch[1]) : null;
    router.replace(pathname, { scroll: false }); // also drops the key from the address bar
    getBuildRequest(editParam)
      .then((build) => {
        if (keyFromLink) {
          savedBuildsStore.set(build.slug, {
            token: keyFromLink,
            title: build.title,
            revision: build.latestRevision,
            savedAt: new Date().toISOString(),
          });
        }
        const editable = Boolean(keyFromLink ?? savedBuildsStore.get(build.slug));
        const current = draftStore.getSnapshot();
        if (current.items.length === 0 || current.saved?.slug === build.slug) {
          draftStore.update((state) => loadSavedBuild(state, build, editable));
        } else {
          setPendingEdit({ build, editable });
        }
      })
      .catch((caught: unknown) => {
        setEditError(
          caught instanceof ApiError ? caught.message : "Could not open the saved build.",
        );
      });
  }, [editParam, hydrated, pathname, router]);

  // Server-authoritative evaluation (D-007): debounced, cancellable, stale responses ignored.
  useEffect(() => {
    if (!draft) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await evaluateBuildRequest(requestBody, controller.signal);
        setEvaluation({ key: requestKey, data, error: null });
      } catch (caught) {
        if (controller.signal.aborted) return;
        const error =
          caught instanceof ApiError
            ? caught
            : new ApiError("Could not reach the server. Check your connection.", 0);
        setEvaluation((previous) => ({ key: requestKey, data: previous?.data ?? null, error }));
      }
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [draft, requestBody, requestKey]);

  const pending = evaluation?.key !== requestKey;
  // While a new evaluation is in flight, keep showing the previous one (marked as checking).
  const current = evaluation?.data ?? null;
  const error = !pending ? (evaluation?.error ?? null) : null;

  // Cache display names from the server so slots render immediately on the next visit.
  useEffect(() => {
    const data = evaluation?.data;
    if (!data || evaluation?.key !== requestKey) return;
    const needsNames = items.some(
      (item, index) => !item.name && data.items[index]?.productId === item.productId,
    );
    if (!needsNames) return;
    draftStore.update((state) => ({
      ...state,
      items: state.items.map((item, index) => {
        const evaluated = data.items[index];
        return !item.name && evaluated?.productId === item.productId
          ? {
              ...item,
              name: evaluated.name,
              manufacturer: evaluated.manufacturer,
              slug: evaluated.slug,
            }
          : item;
      }),
    }));
  }, [evaluation, requestKey, items]);

  const actions = useMemo(
    () => ({
      onAdd: (category: DraftItem["category"]) => setPicker({ category }),
      onReplace: (index: number) => {
        const item = items[index];
        if (item) setPicker({ category: item.category, replaceIndex: index });
      },
      onRemove: (index: number) => draftStore.update((state) => removeItem(state, index)),
      onQuantity: (index: number, quantity: number) =>
        draftStore.update((state) => setQuantity(state, index, quantity)),
    }),
    [items],
  );

  const onSelect = useCallback(
    (
      product: {
        id: string;
        name: string;
        slug: string;
        category: DraftItem["category"];
        manufacturer: { name: string };
      },
      request: PickerRequest,
    ) => {
      const item: DraftItem = {
        category: product.category,
        productId: product.id,
        quantity: 1,
        name: product.name,
        manufacturer: product.manufacturer.name,
        slug: product.slug,
      };
      draftStore.update((state) =>
        request.replaceIndex !== undefined
          ? replaceItem(state, request.replaceIndex, {
              ...item,
              quantity: state.items[request.replaceIndex]?.quantity ?? 1,
            })
          : addItem(state, item),
      );
      setPicker(null);
    },
    [],
  );

  if (!draft) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Skeleton className="h-[640px] w-full rounded-xl" />
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </div>
    );
  }

  const unavailable =
    error?.problem?.code === "NOT_FOUND"
      ? items.filter((item) => error.message.includes(item.productId))
      : [];

  return (
    <>
      {pendingEdit ? (
        <div
          role="status"
          className="mb-4 flex flex-col gap-3 rounded-xl border border-accent/40 bg-accent-soft p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm">
            Open the saved build “{pendingEdit.build.title}”{" "}
            {pendingEdit.editable ? "for editing" : "as a copy"}? Your current draft (
            {draft.items.length} part{draft.items.length === 1 ? "" : "s"}) will be replaced.
          </p>
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                draftStore.update((state) =>
                  loadSavedBuild(state, pendingEdit.build, pendingEdit.editable),
                );
                setPendingEdit(null);
              }}
            >
              Open saved build
            </Button>
            <Button size="sm" onClick={() => setPendingEdit(null)}>
              Keep my draft
            </Button>
          </div>
        </div>
      ) : null}
      {editError ? (
        <p role="alert" className="mb-4 rounded-xl bg-bad-soft p-3 text-sm text-bad">
          {editError}
        </p>
      ) : null}
      {shared && draft.items.length > 0 ? (
        <div
          role="status"
          className="mb-4 flex flex-col gap-3 rounded-xl border border-accent/40 bg-accent-soft p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm">
            You opened a shared build with {shared.length} part{shared.length === 1 ? "" : "s"}.
            Replace your current draft ({draft.items.length} part
            {draft.items.length === 1 ? "" : "s"})?
          </p>
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                handledShare.current = sharedParam;
                draftStore.update((state) => ({ ...state, items: shared }));
                router.replace(pathname, { scroll: false });
              }}
            >
              Open shared build
            </Button>
            <Button
              size="sm"
              onClick={() => {
                handledShare.current = sharedParam;
                router.replace(pathname, { scroll: false });
              }}
            >
              Keep my draft
            </Button>
          </div>
        </div>
      ) : null}
      {sharedInvalid ? (
        <p role="alert" className="mb-4 rounded-xl bg-bad-soft p-3 text-sm text-bad">
          This share link is invalid or was truncated.
        </p>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="mb-4 flex flex-col gap-2 rounded-xl bg-bad-soft p-3 text-sm text-bad sm:flex-row sm:items-center sm:justify-between"
        >
          <span>
            {unavailable.length > 0
              ? "Some parts in this build are no longer in the catalog."
              : error.message}
          </span>
          {unavailable.length > 0 ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                draftStore.update((state) => ({
                  ...state,
                  items: state.items.filter((item) => !unavailable.includes(item)),
                }))
              }
            >
              Remove unavailable parts
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <label className="block">
            <span className="sr-only">Build name</span>
            <input
              value={draft.title}
              maxLength={120}
              onChange={(event) => {
                const title = event.target.value;
                draftStore.update((state) => ({ ...state, title }));
              }}
              placeholder="Untitled build"
              className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-xl font-semibold tracking-tight placeholder:text-fg-subtle hover:border-border focus:border-border-strong focus:bg-surface"
            />
          </label>
          <SlotList items={draft.items} evaluation={current} actions={actions} />
        </div>
        <aside
          id="build-summary"
          className="space-y-4 lg:sticky lg:top-20 lg:self-start"
          aria-label="Build summary"
        >
          <SummaryPanel
            evaluation={current}
            currency={currency}
            pending={pending && items.length > 0}
            onCurrencyChange={(next) =>
              draftStore.update((state) => ({ ...state, currency: next }))
            }
          />
          <PriceByStore evaluation={current} countryName={country.name} />
          <SavePanel draft={draft} />
          <div className="flex flex-wrap gap-2" data-print="hide">
            <Button size="sm" onClick={() => window.print()} disabled={items.length === 0}>
              <PrinterIcon className="size-4" /> Print
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={items.length === 0 && !draft.title && !draft.saved}
              onClick={() => {
                const message = draft.saved
                  ? "Start a new build? The saved build stays available at its link."
                  : "Remove all parts and start a new build?";
                if (window.confirm(message)) {
                  draftStore.update((state) => ({ ...state, items: [], title: "", saved: null }));
                }
              }}
            >
              <TrashIcon className="size-4" /> New build
            </Button>
          </div>
          <Card>
            <CardHeader
              title="Compatibility findings"
              description="Grouped by outcome. Expand a finding for its evidence."
            />
            <div className="p-4">
              {current ? (
                <FindingsPanel evaluation={current} />
              ) : (
                <Skeleton className="h-24 w-full" />
              )}
            </div>
          </Card>
        </aside>
      </div>

      <MobileBuildBar evaluation={current} pending={pending && items.length > 0} />
      <ComponentPicker
        request={picker}
        buildItems={requestBody.items}
        currency={currency}
        region={country.code}
        onSelect={onSelect}
        onClose={() => setPicker(null)}
      />
    </>
  );
}
