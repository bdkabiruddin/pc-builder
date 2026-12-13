import type { Metadata } from "next";
import { STATUS_META, VERDICT_META } from "@/components/compat/status";
import { Badge, TONE_SURFACE } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ENGINE_VERSION } from "@/domain/compatibility/engine";
import { DEFAULT_RULES } from "@/domain/compatibility/rules";
import { COMPATIBILITY_STATUSES, RULE_GROUPS } from "@/domain/compatibility/types";
import { POWER_MODEL } from "@/domain/power/power";
import { FRESHNESS_THRESHOLDS_DAYS } from "@/domain/pricing/prices";

export const metadata: Metadata = {
  title: "Methodology",
  description: "How compatibility, data provenance, power estimates and prices work.",
};

const GROUP_LABELS: Record<(typeof RULE_GROUPS)[number], string> = {
  "cpu-motherboard": "CPU & motherboard",
  memory: "Memory",
  gpu: "Graphics",
  cooling: "Cooling",
  power: "Power supply",
  storage: "Storage",
  case: "Case & fans",
  display: "Display",
  software: "Software",
};

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20">
      <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-fg-muted">{children}</div>
    </section>
  );
}

export default function MethodologyPage() {
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="On this page" className="hidden text-sm lg:block">
        <ul className="sticky top-20 space-y-1.5 text-fg-muted">
          {[
            ["statuses", "Outcomes & verdict"],
            ["provenance", "Data provenance"],
            ["rules", "Rule catalogue"],
            ["power", "Power model"],
            ["pricing", "Prices"],
            ["limits", "Known limitations"],
          ].map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="hover:text-fg">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="max-w-3xl space-y-12">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight">Methodology</h1>
          <p className="mt-2 text-lg text-fg-muted">
            Compatibility is decided by deterministic, versioned rules applied to specifications
            with recorded provenance. This page documents exactly how. Compatibility engine version{" "}
            <span className="font-mono">{ENGINE_VERSION}</span>.
          </p>
        </header>

        <Section id="statuses" title="Outcomes and the overall verdict">
          <p>Every check returns one of five outcomes:</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {COMPATIBILITY_STATUSES.map((status) => {
              const meta = STATUS_META[status];
              return (
                <li
                  key={status}
                  className="flex gap-3 rounded-xl border border-border bg-surface p-3"
                >
                  <span
                    className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg ${TONE_SURFACE[meta.tone]}`}
                  >
                    <meta.Icon className="size-4" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-fg">{meta.label}</span>
                    <span className="text-sm">{meta.description}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p>
            Each check also has a <strong className="text-fg">severity</strong> (critical, major,
            minor or info). The build verdict is the worst applicable outcome. An <em>unknown</em>{" "}
            result on a critical or major check makes the verdict{" "}
            <Badge tone="unknown">{VERDICT_META.unverified.label}</Badge>. A build is only called{" "}
            <Badge tone="ok">Compatible</Badge> when every applicable check passed on known data.
            Unknown minor checks are listed separately and do not block the verdict.
          </p>
          <p>
            A finding&apos;s confidence comes from the weakest specification it used. Unverified
            data is capped at medium confidence. Disputed, community and estimated data are capped
            at low. If a check fails internally, it is reported as unknown and never as compatible.
          </p>
        </Section>

        <Section id="provenance" title="Data provenance">
          <p>
            Specifications are stored one value at a time. Each value records its source
            (manufacturer, retailer, review, community, import, curated seed or estimate), a
            confidence level, a verification state and when it was recorded. A changed value
            supersedes the old one instead of overwriting it, so the full history is preserved.
          </p>
          <p>
            Community submissions are stored as <em>candidates</em>. They never replace a selected
            value until a reviewer approves them. Specifications we don&apos;t have are shown as
            unknown. We never fill them in with assumptions.
          </p>
          <p>
            The current catalog is a curated{" "}
            <strong className="text-fg">seed dataset that has not yet been verified</strong> against
            manufacturer documentation. Every value is labelled unverified until an editor checks
            it.
          </p>
        </Section>

        <Section id="rules" title={`Rule catalogue (${DEFAULT_RULES.length} rules)`}>
          {RULE_GROUPS.map((group) => {
            const rules = DEFAULT_RULES.filter((rule) => rule.group === group);
            if (rules.length === 0) return null;
            return (
              <Card key={group} className="overflow-hidden">
                <h3 className="border-b border-border bg-surface-2 px-4 py-2 text-sm font-semibold text-fg">
                  {GROUP_LABELS[group]}
                </h3>
                <ul className="divide-y divide-border">
                  {rules.map((rule) => (
                    <li key={rule.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-fg">{rule.title}</span>
                        <Badge>{rule.severity}</Badge>
                        <code className="font-mono text-xs text-fg-subtle">
                          {rule.id} v{rule.version}
                        </code>
                      </div>
                      <p className="mt-1 text-sm">{rule.description}</p>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </Section>

        <Section id="power" title="Power model">
          <p>
            CPU and GPU power come from specifications: maximum package power (AMD PPT or Intel
            PL2/MTP) and total board power. For AMD AM4/AM5 processors without a published package
            power, we derive it as TDP × {POWER_MODEL.amdPptFactor}, which is AMD&apos;s own PPT
            definition. Intel package power is never guessed from base power.
          </p>
          <p>
            Small loads use versioned typical values (model{" "}
            <span className="font-mono">{POWER_MODEL.version}</span>): motherboard{" "}
            {POWER_MODEL.motherboardW} W, DDR5 module {POWER_MODEL.memoryModuleW.DDR5} W, NVMe{" "}
            {POWER_MODEL.nvmeW} W (PCIe 5.0: {POWER_MODEL.nvmeGen5W} W), SATA SSD{" "}
            {POWER_MODEL.sataSsdW} W, HDD {POWER_MODEL.hddW} W, fan {POWER_MODEL.fanW} W, pump{" "}
            {POWER_MODEL.pumpW} W, USB peripherals {POWER_MODEL.usbPeripheralsW} W. These are
            labelled <em>modeled</em> in every breakdown.
          </p>
          <p>
            The recommended PSU is the sustained load × {POWER_MODEL.psuHeadroomFactor}, rounded up
            to {POWER_MODEL.psuRoundingW} W. The GPU vendor&apos;s minimum PSU recommendation is
            checked separately.
          </p>
        </Section>

        <Section id="pricing" title="Prices">
          <p>
            Every price has a kind: <em>live</em> (authorized API), <em>feed</em> (permitted
            retailer feed), <em>manual</em> (checked by a curator), <em>MSRP</em> (launch reference)
            or <em>estimated</em>. MSRP and estimates are references, not offers. Freshness
            thresholds in days (fresh / aging, older is stale): live{" "}
            {FRESHNESS_THRESHOLDS_DAYS.live.join(" / ")}, feed{" "}
            {FRESHNESS_THRESHOLDS_DAYS.feed.join(" / ")}, manual{" "}
            {FRESHNESS_THRESHOLDS_DAYS.manual.join(" / ")}.
          </p>
          <p>
            Build totals only add up priced parts and always say how many parts are priced. A
            missing price is never counted as zero, and prices are never converted between
            currencies without being labelled as estimates. We do not scrape retailer websites.
            Retail prices (including Bangladeshi retailers in BDT) will come from permitted feeds
            and manual curation.
          </p>
        </Section>

        <Section id="limits" title="Known limitations">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Seed specifications are unverified. Many motherboard details (slot layouts, lane
              sharing, headers) are unknown.
            </li>
            <li>
              Radiator thickness, VRM-heatsink clearance, standoff layouts and vertical GPU mounting
              are not checked yet.
            </li>
            <li>
              Monitor checks cover connector compatibility, not link bandwidth at a given resolution
              and refresh rate.
            </li>
            <li>
              Performance (FPS) estimates are not shown: we will only show measured benchmarks with
              sources.
            </li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
