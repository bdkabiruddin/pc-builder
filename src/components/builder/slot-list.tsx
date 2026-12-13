"use client";

import Link from "next/link";
import { StatusBadge } from "@/components/compat/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MinusIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { statusForItem } from "@/domain/compatibility/item-status";
import type { CompatibilityStatus, Finding } from "@/domain/compatibility/types";
import { CATEGORY_LIST, type CategoryCode, type CategoryGroup } from "@/domain/hardware/categories";
import type { DraftEvaluationJson } from "@/lib/contracts";
import type { DraftItem } from "./draft-store";

const GROUP_TITLES: Record<CategoryGroup, string> = {
  core: "Core components",
  cooling: "Cooling",
  software: "Software",
  peripheral: "Peripherals",
};

/** Worst blocking status among findings that involve the given line item. */
function itemStatus(
  evaluation: DraftEvaluationJson | null,
  itemId: string,
): CompatibilityStatus | null {
  if (!evaluation) return null;
  return statusForItem(evaluation.compatibility.findings as Finding[], itemId).status;
}

export interface SlotActions {
  readonly onAdd: (category: CategoryCode) => void;
  readonly onReplace: (index: number) => void;
  readonly onRemove: (index: number) => void;
  readonly onQuantity: (index: number, quantity: number) => void;
}

export function SlotList({
  items,
  evaluation,
  actions,
}: {
  items: readonly DraftItem[];
  evaluation: DraftEvaluationJson | null;
  actions: SlotActions;
}) {
  const requirements = new Map(
    evaluation?.completion.requirements.map((requirement) => [requirement.category, requirement]) ??
      [],
  );
  const groups = (Object.keys(GROUP_TITLES) as CategoryGroup[]).map((group) => ({
    group,
    categories: CATEGORY_LIST.filter((category) => category.group === group),
  }));

  return (
    <div className="space-y-6">
      {groups.map(({ group, categories }) => (
        <section key={group} aria-labelledby={`slots-${group}`}>
          <h2
            id={`slots-${group}`}
            className="mb-2 text-xs font-semibold tracking-wide text-fg-muted uppercase"
          >
            {GROUP_TITLES[group]}
          </h2>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {categories.map((category) => {
              const entries = items
                .map((item, index) => ({ item, index }))
                .filter(({ item }) => item.category === category.code);
              const requirement = requirements.get(category.code);
              const canAdd = entries.length < category.slot.maxItems;
              return (
                <li key={category.code} className="p-3 sm:px-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-semibold">{category.label}</span>
                      {requirement?.state === "missing" ? (
                        <Badge tone="attention">Required</Badge>
                      ) : null}
                      {requirement?.state === "not_required" && entries.length === 0 ? (
                        <Badge>Optional</Badge>
                      ) : null}
                    </div>
                    {canAdd ? (
                      <Button
                        size="sm"
                        variant={
                          entries.length === 0
                            ? requirement?.state === "missing"
                              ? "primary"
                              : "secondary"
                            : "ghost"
                        }
                        onClick={() => actions.onAdd(category.code)}
                        aria-label={
                          entries.length === 0
                            ? `Add ${category.label}`
                            : `Add another ${category.label}`
                        }
                        data-print="hide"
                      >
                        <PlusIcon className="size-4" />
                        {entries.length === 0 ? (
                          <>
                            {/* Phones: short label; the accessible name stays "Add <part>". */}
                            <span className="sm:hidden">Add</span>
                            <span className="hidden sm:inline">Add {category.label}</span>
                          </>
                        ) : (
                          "Add another"
                        )}
                      </Button>
                    ) : null}
                  </div>
                  {requirement?.reason &&
                  (requirement.state === "missing" ||
                    (requirement.state === "not_required" && entries.length === 0)) ? (
                    <p className="mt-1 text-xs text-fg-muted">{requirement.reason}</p>
                  ) : null}
                  {entries.length > 0 ? (
                    <ul className="mt-2 space-y-2">
                      {entries.map(({ item, index }) => {
                        // Ignore stale evaluation rows while a new evaluation is in flight.
                        const candidate = evaluation?.items[index];
                        const evaluated =
                          candidate?.productId === item.productId ? candidate : undefined;
                        const status = evaluated ? itemStatus(evaluation, evaluated.itemId) : null;
                        const name = evaluated?.name ?? item.name ?? "Loading…";
                        const manufacturer = evaluated?.manufacturer ?? item.manufacturer;
                        const slug = evaluated?.slug ?? item.slug;
                        return (
                          <li
                            key={`${item.productId}-${index}`}
                            className="flex flex-col gap-2 rounded-lg bg-surface-2 p-2.5 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm">
                                {slug ? (
                                  <Link href={`/products/${slug}`} className="hover:text-accent">
                                    {manufacturer ? (
                                      <span className="text-fg-muted">{manufacturer} </span>
                                    ) : null}
                                    {name}
                                  </Link>
                                ) : (
                                  name
                                )}
                              </p>
                            </div>
                            <div className="flex items-center gap-2" data-print="hide">
                              {status && status !== "compatible" ? (
                                <StatusBadge status={status} short />
                              ) : null}
                              {category.slot.maxQuantity > 1 ? (
                                <div
                                  className="flex items-center rounded-lg border border-border-strong bg-surface"
                                  role="group"
                                  aria-label={`Quantity of ${name}`}
                                >
                                  <button
                                    type="button"
                                    className="inline-flex size-7 items-center justify-center text-fg-muted hover:text-fg disabled:opacity-40 pointer-coarse:size-10"
                                    onClick={() => actions.onQuantity(index, item.quantity - 1)}
                                    disabled={item.quantity <= 1}
                                    aria-label="Decrease quantity"
                                  >
                                    <MinusIcon className="size-3.5" />
                                  </button>
                                  <span
                                    className="w-6 text-center font-mono text-sm tabular"
                                    aria-live="polite"
                                  >
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    className="inline-flex size-7 items-center justify-center text-fg-muted hover:text-fg disabled:opacity-40 pointer-coarse:size-10"
                                    onClick={() => actions.onQuantity(index, item.quantity + 1)}
                                    disabled={item.quantity >= category.slot.maxQuantity}
                                    aria-label="Increase quantity"
                                  >
                                    <PlusIcon className="size-3.5" />
                                  </button>
                                </div>
                              ) : null}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => actions.onReplace(index)}
                              >
                                Replace
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => actions.onRemove(index)}
                                aria-label={`Remove ${name}`}
                              >
                                <TrashIcon className="size-4" />
                              </Button>
                            </div>
                            <span className="hidden text-sm print:inline">× {item.quantity}</span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
