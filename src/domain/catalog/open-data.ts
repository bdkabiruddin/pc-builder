/**
 * The open dataset (D-024): what anyone may download, reuse and improve. Hardware facts with
 * their provenance, under CC BY-SA 4.0. Manufacturer photos and shop prices are not part of it:
 * photos belong to the manufacturers, and prices are read from shops' pages for this site only.
 */

export const OPEN_DATA_LICENSE = {
  id: "CC-BY-SA-4.0",
  name: "Creative Commons Attribution-ShareAlike 4.0 International",
  url: "https://creativecommons.org/licenses/by-sa/4.0/",
  attribution: "PC Builder contributors",
} as const;

export const OPEN_DATA_EXCLUSIONS = [
  "Product photos: they belong to the manufacturers and are only shown from their sites.",
  "Shop prices and stock: read from shops' pages for this site; see each shop for its terms.",
  "Draft products that no shop in a supported country is known to sell yet.",
] as const;

export interface OpenSpecValue {
  readonly value: unknown;
  readonly verification: string;
  readonly confidence: string;
  readonly source: { readonly kind: string | null; readonly name: string | null };
  /** Where the value can be checked, when recorded. */
  readonly sourceUrl: string | null;
}

export interface OpenProduct {
  readonly slug: string;
  readonly category: string;
  readonly manufacturer: string;
  readonly name: string;
  readonly modelNumber: string | null;
  readonly productLine: string | null;
  readonly generation: string | null;
  readonly releaseDate: string | null;
  readonly lifecycle: string;
  readonly officialUrl: string | null;
  readonly specs: Readonly<Record<string, OpenSpecValue>>;
}

export interface OpenDataset {
  readonly name: string;
  readonly description: string;
  readonly license: typeof OPEN_DATA_LICENSE;
  readonly excluded: readonly string[];
  readonly contribute: string;
  readonly generatedAt: string;
  readonly counts: {
    readonly manufacturers: number;
    readonly products: number;
    readonly specs: number;
  };
  readonly attributes: readonly {
    readonly key: string;
    readonly category: string;
    readonly label: string;
    readonly unit: string | null;
    readonly critical: boolean;
  }[];
  readonly manufacturers: readonly {
    readonly slug: string;
    readonly name: string;
    readonly websiteUrl: string | null;
  }[];
  readonly shops: readonly {
    readonly slug: string;
    readonly name: string;
    readonly country: string;
    readonly websiteUrl: string | null;
    readonly kind: string;
  }[];
  readonly products: readonly OpenProduct[];
}

function csvCell(value: unknown): string {
  let text: string;
  if (value === null || value === undefined) text = "";
  else if (Array.isArray(value) && value.every((item) => typeof item !== "object"))
    text = value.join("; ");
  else if (typeof value === "object") text = JSON.stringify(value);
  else text = String(value);
  // Spreadsheets run cells starting with these as formulas; a leading apostrophe keeps them text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * One category as CSV for spreadsheets: a row per product, a column per specification (values
 * only; the JSON download carries each value's source and verification).
 */
export function categoryCsv(dataset: OpenDataset, category: string): string {
  const attributes = dataset.attributes.filter((attribute) => attribute.category === category);
  const header = [
    "slug",
    "manufacturer",
    "name",
    "part_number",
    "official_page",
    ...attributes.map((attribute) => attribute.key),
  ];
  const rows = dataset.products
    .filter((product) => product.category === category)
    .map((product) => [
      product.slug,
      product.manufacturer,
      product.name,
      product.modelNumber,
      product.officialUrl,
      ...attributes.map((attribute) => product.specs[attribute.key]?.value),
    ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
