import type { Metadata } from "next";
import { Suspense } from "react";
import { BuilderWorkspace } from "@/components/builder/builder-workspace";
import { Skeleton } from "@/components/ui/skeleton";
import { isRegionCode, type RegionCode } from "@/domain/pricing/regions";

export const metadata: Metadata = {
  title: "PC Builder",
  description:
    "Configure a PC with live, explainable compatibility checks, power estimation and pricing.",
};

// Read without the env() validator so this page can be prerendered at build time.
const DEFAULT_REGION: RegionCode = isRegionCode(process.env.DEFAULT_REGION)
  ? process.env.DEFAULT_REGION
  : "BD";

export default function BuilderPage() {
  return (
    // Below lg a status bar is pinned to the bottom: keep the last controls clear of it.
    <div className="mx-auto max-w-7xl px-4 py-8 max-lg:pb-24 sm:px-6">
      <div className="mb-6 flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Build your PC</h1>
        <p className="text-fg-muted">
          Choose parts and every change is re-checked. Your draft is saved in this browser. Share it
          as a link at any time.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <Skeleton className="h-[640px] w-full rounded-xl" />
            <Skeleton className="h-[420px] w-full rounded-xl" />
          </div>
        }
      >
        <BuilderWorkspace defaultRegion={DEFAULT_REGION} />
      </Suspense>
    </div>
  );
}
