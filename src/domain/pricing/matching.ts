import type { CategoryCode } from "../hardware/categories";

/**
 * Decides whether a shop page (its URL slug or title) is the same product as a catalog entry
 * (D-022). Strict by design: a wrong match shows a wrong price, so anything uncertain goes to
 * review instead of being confirmed automatically.
 */
export interface MatchSubject {
  readonly manufacturer: string;
  readonly name: string;
  readonly modelNumber?: string | null;
  readonly category: CategoryCode;
  /**
   * Words from the product's own data that shops often add to titles: generation, product line,
   * codename, family, socket, chipset ("12th Gen Alder Lake"). Never required, never penalized.
   */
  readonly contextWords?: readonly string[];
}

export type MatchVerdict = "strong" | "weak" | "none";

export interface MatchResult {
  readonly verdict: MatchVerdict;
  /** 0–100. */
  readonly score: number;
  readonly reasons: readonly string[];
  /** Words beyond our name and the brand, neutral ones included: fewer means a closer page. */
  readonly extraWords?: number;
}

/** Words that mark a different product: ready-made PCs, bundles, laptops. */
const NOT_A_COMPONENT = new Set([
  "pc",
  "laptop",
  "notebook",
  "combo",
  "bundle",
  "build",
  "package",
  "refurbished",
  "used",
  "renewed",
]);

/** Words that mark a different variant of the same model line when we don't have them. */
const VARIANT_WORDS = new Set([
  "ti",
  "super",
  "xt",
  "xtx",
  "gre",
  "x3d",
  "oc",
  "pro",
  "plus",
  "max",
  "ultra",
  "lite",
  "mini",
  "white",
  "black",
  "pink",
  "tray",
  "mpk",
  "oem",
  "chinese",
  "v2",
  "v3",
  "wifi",
  "ax",
  "ddr4",
  "ddr5",
  "d4",
  "d5",
]);

const NEUTRAL_WORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "of",
  "new",
  "official",
  "edition",
  "processor",
  "cpu",
  "desktop",
  "motherboard",
  "mainboard",
  "board",
  "graphics",
  "card",
  "gpu",
  "video",
  "gaming",
  "ssd",
  "nvme",
  "m",
  "pcie",
  "gen",
  "gen4",
  "gen3",
  "gen5",
  "internal",
  "solid",
  "state",
  "drive",
  "hdd",
  "hard",
  "disk",
  "ram",
  "memory",
  "dimm",
  "udimm",
  "kit",
  "power",
  "supply",
  "psu",
  "watt",
  "modular",
  "fully",
  "full",
  "semi",
  "non",
  "certified",
  "80",
  "gold",
  "bronze",
  "platinum",
  "titanium",
  "casing",
  "case",
  "cabinet",
  "tower",
  "mid",
  "atx",
  "matx",
  "micro",
  "itx",
  "cooler",
  "cooling",
  "fan",
  "fans",
  "air",
  "liquid",
  "aio",
  "rgb",
  "argb",
  "socket",
  "am4",
  "am5",
  "lga1700",
  "lga1851",
  "lga",
  "boxed",
  "box",
  "retail",
]);

/** Extra words that are normal in one category's titles but mark variants elsewhere. */
const CATEGORY_NEUTRAL: Partial<Record<CategoryCode, ReadonlySet<string>>> = {
  cpu: new Set([
    "radeon",
    "vega",
    "integrated",
    "uhd",
    "iris",
    "unlocked",
    "wraith",
    "stealth",
    "spire",
    "prism",
    "cooler",
  ]),
  psu: new Set(["plus", "white", "atx", "atx3", "pcie5", "black"]),
  case: new Set(["tempered", "glass", "panel"]),
  memory: new Set(["ddr4", "ddr5", "desktop", "cl"]),
};

/**
 * Words naming another kind of part: a title with them is a bundle ("CPU and 8GB RAM 256GB SSD")
 * or a different product (laptop memory, an SSD enclosure), never the component itself.
 */
const FOREIGN_WORDS: Partial<Record<CategoryCode, ReadonlySet<string>>> = {
  cpu: new Set([
    "ram",
    "ssd",
    "hdd",
    "nvme",
    "motherboard",
    "mainboard",
    "gpu",
    "rtx",
    "gtx",
    "rx",
    "monitor",
    "psu",
    "casing",
  ]),
  gpu: new Set(["processor", "cpu", "ryzen", "motherboard", "ram", "ssd", "monitor", "laptop"]),
  motherboard: new Set(["processor", "ssd", "gpu", "rtx", "gtx", "monitor"]),
  memory: new Set(["processor", "ssd", "motherboard", "gpu", "sodimm", "so"]),
  storage: new Set([
    "processor",
    "motherboard",
    "gpu",
    "enclosure",
    "adapter",
    "external",
    "portable",
    "caddy",
  ]),
  psu: new Set(["processor", "motherboard", "ssd", "ram"]),
  case: new Set(["processor", "motherboard", "ssd", "ram"]),
};

/** "12th", "3rd": generation ordinals that shops add to CPU titles. */
const ORDINAL = /^\d+(?:st|nd|rd|th)$/;
/** A storage or memory capacity ("8g", "512g", "1t") in a title where our name has none. */
const CAPACITY = /^\d+[gt]$/;

/** Clock speeds and similar measurements in shop titles, e.g. "3.7ghz", "750w". */
const MEASUREMENT = /^\d+(?:ghz|w|mm)$|^\d$/;

/** Units written differently by shops: 3200mhz → 3200, 8gb → 8g, 1tb → 1t. */
function normalizeToken(token: string): string {
  return token
    .replace(/^(\d+)(?:mhz|mts|mt)$/, "$1")
    .replace(/^(\d+)(?:gb|g)$/, "$1g")
    .replace(/^(\d+)(?:tb|t)$/, "$1t");
}

export function matchTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/https?:\/\/[^/]+\//, "")
    .replace(/\bwi-?fi\b/g, "wifi")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(normalizeToken);
}

/**
 * Our name's words, split into hard ones (must appear) and soft ones (disambiguators shops often
 * leave out: text in parentheses, years, CAS latency).
 */
export function subjectTokens(name: string): { hard: Set<string>; soft: Set<string> } {
  const inParentheses = [...name.matchAll(/\(([^)]*)\)/g)].map((match) => match[1] ?? "");
  const soft = new Set(inParentheses.flatMap(matchTokens));
  const hard = new Set<string>();
  for (const token of matchTokens(name.replace(/\([^)]*\)/g, " "))) {
    if (/^(19|20)\d\d$/.test(token) || /^cl\d+$/.test(token)) soft.add(token);
    else hard.add(token);
  }
  for (const token of hard) soft.delete(token);
  return { hard, soft };
}

function compact(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Whether a text (page title, SKU, address) contains the box part number as a whole: separators
 * may differ ("100-100000252BOX" = "100100000252box"), but the number must not continue into a
 * longer one ("CMH32GX5M2E6000C36" is not "CMH32GX5M2E6000C36C", a different kit).
 */
export function containsModelNumber(text: string, modelNumber: string | null | undefined): boolean {
  if (!modelNumber) return false;
  const target = compact(modelNumber);
  if (target.length < 5) return false;
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  for (let start = 0; start < tokens.length; start += 1) {
    let joined = "";
    for (let end = start; end < tokens.length && joined.length < target.length; end += 1) {
      joined += tokens[end];
      if (joined === target) return true;
    }
  }
  return false;
}

export function scoreListing(subject: MatchSubject, candidate: string): MatchResult {
  const reasons: string[] = [];
  const { hard, soft } = subjectTokens(subject.name);
  const manufacturer = new Set(matchTokens(subject.manufacturer));
  const categoryNeutral = CATEGORY_NEUTRAL[subject.category] ?? new Set<string>();
  const foreign = FOREIGN_WORDS[subject.category] ?? new Set<string>();
  const context = new Set((subject.contextWords ?? []).flatMap(matchTokens));
  const tokens = matchTokens(candidate);
  const candidateSet = new Set(tokens);

  const missing = [...hard].filter((token) => !candidateSet.has(token));
  if (missing.length > 0) {
    return { verdict: "none", score: 0, reasons: [`missing: ${missing.join(", ")}`] };
  }
  const extras = tokens.filter(
    (token) =>
      !hard.has(token) &&
      !soft.has(token) &&
      !manufacturer.has(token) &&
      !NEUTRAL_WORDS.has(token) &&
      !categoryNeutral.has(token) &&
      !context.has(token) &&
      !ORDINAL.test(token) &&
      !MEASUREMENT.test(token),
  );
  const hasCapacity = [...hard, ...soft].some((token) => CAPACITY.test(token));
  const notComponent = extras.filter(
    (token) =>
      NOT_A_COMPONENT.has(token) ||
      foreign.has(token) ||
      (!hasCapacity &&
        (subject.category === "cpu" || subject.category === "gpu") &&
        CAPACITY.test(token)),
  );
  if (notComponent.length > 0) {
    return {
      verdict: "none",
      score: 0,
      reasons: [`not a single component: ${notComponent.join(", ")}`],
    };
  }
  const variants = [...new Set(extras.filter((token) => VARIANT_WORDS.has(token)))];
  const unknown = [...new Set(extras.filter((token) => !VARIANT_WORDS.has(token)))];
  const softMissing = [...soft].filter((token) => !candidateSet.has(token));
  let score = 100 - Math.min(30, unknown.length * 8) - Math.min(20, softMissing.length * 10);
  if (unknown.length > 0) reasons.push(`extra words: ${unknown.join(", ")}`);
  if (softMissing.length > 0) reasons.push(`not stated: ${softMissing.join(", ")}`);
  if (variants.length > 0) {
    score = Math.min(score, 55);
    reasons.push(`possibly another variant: ${variants.join(", ")}`);
  }
  if (!tokens.some((token) => manufacturer.has(token))) reasons.push("manufacturer not named");
  const verdict: MatchVerdict =
    variants.length === 0 && softMissing.length === 0 && score >= 84 ? "strong" : "weak";
  const extraWords = tokens.filter(
    (token) => !hard.has(token) && !soft.has(token) && !manufacturer.has(token),
  ).length;
  return { verdict, score: Math.max(0, score), reasons, extraWords };
}
