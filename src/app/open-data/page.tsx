import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ExternalIcon } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/button";
import { OPEN_DATA_EXCLUSIONS, OPEN_DATA_LICENSE } from "@/domain/catalog/open-data";
import { CATEGORIES, CATEGORY_CODES } from "@/domain/hardware/categories";
import { DATA_ISSUE_URL, REPOSITORY_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Open data",
  description:
    "Download the PC component catalog with sources for every value, reuse it under CC BY-SA 4.0, and help make it more accurate.",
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

const external = "inline-flex items-center gap-0.5 font-medium text-accent hover:underline";

export default function OpenDataPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-12 px-4 py-10 sm:px-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Open data</h1>
        <p className="mt-2 text-lg text-fg-muted">
          The component catalog behind this site is open. Download it, use it in your own projects,
          and help make it more accurate. Every value says where it came from and whether it was
          checked against the manufacturer&apos;s documentation.
        </p>
      </header>

      <Section id="download" title="Download">
        <Card className="space-y-4 p-5">
          <div>
            <p className="font-medium text-fg">Everything, with sources (JSON)</p>
            <p className="mt-1 text-sm">
              Products with official names, box-label part numbers, official pages and
              specifications. Each value carries its source, source link, verification and
              confidence. Updated continuously.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href="/api/v1/open-data?download" className={buttonClass("primary")} download>
                Download JSON
              </a>
              {/* A JSON file, not a page: a plain link, so the browser loads it directly. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/api/v1/open-data" className={buttonClass("secondary")}>
                View in the browser
              </a>
            </div>
          </div>
          <div className="border-t border-border pt-4">
            <p className="font-medium text-fg">One category for spreadsheets (CSV)</p>
            <p className="mt-1 text-sm">
              A row per product and a column per specification. Values only; use the JSON for
              sources.
            </p>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {CATEGORY_CODES.map((code) => (
                <li key={code}>
                  <a
                    href={`/api/v1/open-data/${code}.csv`}
                    className="font-medium text-accent hover:underline pointer-coarse:inline-block pointer-coarse:py-1.5"
                    download
                  >
                    {CATEGORIES[code].pluralLabel}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </Card>
        <p className="text-sm">
          A value that is not in the data is <strong className="text-fg">unknown</strong>: it is
          never filled in with a guess. Products that no shop is known to sell yet are left out
          until they are confirmed.
        </p>
      </Section>

      <Section id="license" title="License">
        <p>
          The data is licensed under{" "}
          <a href={OPEN_DATA_LICENSE.url} className={external} rel="license noopener noreferrer">
            {OPEN_DATA_LICENSE.name} <ExternalIcon className="size-3" />
          </a>{" "}
          ({OPEN_DATA_LICENSE.id}). In short, you may use, share and change it for any purpose,
          including commercial use, as long as you:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            credit &ldquo;{OPEN_DATA_LICENSE.attribution}&rdquo; with a link to this site, and say
            whether you changed the data;
          </li>
          <li>share data you build from it under the same license.</li>
        </ul>
        <p>Not included, and not covered by the license:</p>
        <ul className="list-disc space-y-1 pl-5">
          {OPEN_DATA_EXCLUSIONS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>
          The site&apos;s source code is open too, under the MIT license, on{" "}
          <a href={REPOSITORY_URL} className={external} rel="noopener noreferrer">
            GitHub <ExternalIcon className="size-3" />
          </a>
          .
        </p>
      </Section>

      <Section id="contribute" title="Help make it accurate">
        <p>
          Found a wrong or missing value? On any product page, choose{" "}
          <strong className="text-fg">Suggest a correction</strong> and add a link to where the
          value is published. You don&apos;t need an account. You can also correct the
          product&apos;s official name, its part number or its official page, or report a wrong
          photo, shop price or duplicate.
        </p>
        <p>The best sources are, in order:</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>the manufacturer&apos;s product page or specification sheet;</li>
          <li>the manufacturer&apos;s manual or datasheet (PDF);</li>
          <li>a detailed independent review that measured or photographed the part.</li>
        </ol>
        <p>Shop listings are not good sources: they are often copied from other products.</p>
        <p>
          If you work with Git, you can also{" "}
          <a href={DATA_ISSUE_URL} className={external} rel="noopener noreferrer">
            open an issue <ExternalIcon className="size-3" />
          </a>{" "}
          or send a pull request that edits the files in{" "}
          <code className="font-mono text-sm">data/</code>.
        </p>
      </Section>

      <Section id="review" title="How suggestions are reviewed">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Your suggestion waits in a review queue; nothing on the site changes yet.</li>
          <li>A person opens your source and compares it with the suggested value.</li>
          <li>
            If the source confirms it, the value is published with your source link. Values from the
            manufacturer&apos;s own site are marked <strong className="text-fg">verified</strong>;
            values from other sources stay <strong className="text-fg">unverified</strong>.
          </li>
          <li>
            The previous value is kept in the history, so every change can be traced and undone.
          </li>
        </ol>
        <p>
          Suggestions without a source, or whose source shows a different value, are declined.
          Unreviewed suggestions never replace official specifications. See the{" "}
          <Link href="/methodology#provenance" className="font-medium text-accent hover:underline">
            methodology
          </Link>{" "}
          for how sources and verification are shown.
        </p>
      </Section>
    </div>
  );
}
