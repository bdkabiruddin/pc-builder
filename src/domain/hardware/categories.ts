/**
 * Hardware category registry.
 *
 * Adding a category = add it here, add its attributes in ./attributes, and add seed rows.
 * No database migration is required (categories are mirrored into the `categories` table by the
 * registry sync that runs with the seed/migrate scripts).
 */

export const CATEGORY_CODES = [
  "cpu",
  "cpu_cooler",
  "motherboard",
  "memory",
  "gpu",
  "storage",
  "case",
  "psu",
  "case_fan",
  "os",
  "monitor",
  "keyboard",
  "mouse",
  "audio",
  "accessory",
] as const;

export type CategoryCode = (typeof CATEGORY_CODES)[number];

export function isCategoryCode(value: string): value is CategoryCode {
  return (CATEGORY_CODES as readonly string[]).includes(value);
}

export type CategoryGroup = "core" | "cooling" | "software" | "peripheral";

/**
 * How a category participates in a build.
 *  - `required`: "always" | "never" | "conditional" (decided by build completion logic)
 *  - `maxItems`: distinct line items allowed in one build
 *  - `maxQuantity`: maximum quantity per line item (1 = no quantities)
 */
export interface SlotRules {
  readonly required: "always" | "never" | "conditional";
  readonly maxItems: number;
  readonly maxQuantity: number;
}

export interface CategoryDefinition {
  readonly code: CategoryCode;
  readonly label: string;
  readonly pluralLabel: string;
  /** URL segment used by catalog pages, e.g. /components/cpus */
  readonly slug: string;
  readonly group: CategoryGroup;
  readonly description: string;
  readonly slot: SlotRules;
}

export const CATEGORIES: Readonly<Record<CategoryCode, CategoryDefinition>> = {
  cpu: {
    code: "cpu",
    label: "CPU",
    pluralLabel: "CPUs",
    slug: "cpus",
    group: "core",
    description: "Processors: socket, cores, clocks, power, memory and PCIe support.",
    slot: { required: "always", maxItems: 1, maxQuantity: 1 },
  },
  cpu_cooler: {
    code: "cpu_cooler",
    label: "CPU Cooler",
    pluralLabel: "CPU Coolers",
    slug: "cpu-coolers",
    group: "cooling",
    description: "Air coolers and liquid (AIO) coolers.",
    slot: { required: "conditional", maxItems: 1, maxQuantity: 1 },
  },
  motherboard: {
    code: "motherboard",
    label: "Motherboard",
    pluralLabel: "Motherboards",
    slug: "motherboards",
    group: "core",
    description: "Socket, chipset, form factor, memory, expansion and connectivity.",
    slot: { required: "always", maxItems: 1, maxQuantity: 1 },
  },
  memory: {
    code: "memory",
    label: "Memory",
    pluralLabel: "Memory Kits",
    slug: "memory",
    group: "core",
    description: "RAM kits: generation, capacity, speed, timings, ECC.",
    slot: { required: "always", maxItems: 4, maxQuantity: 4 },
  },
  gpu: {
    code: "gpu",
    label: "Graphics Card",
    pluralLabel: "Graphics Cards",
    slug: "gpus",
    group: "core",
    description: "Discrete GPUs: performance class, VRAM, power, dimensions, outputs.",
    slot: { required: "conditional", maxItems: 4, maxQuantity: 4 },
  },
  storage: {
    code: "storage",
    label: "Storage",
    pluralLabel: "Storage Drives",
    slug: "storage",
    group: "core",
    description: "NVMe SSDs, SATA SSDs and hard drives.",
    slot: { required: "always", maxItems: 8, maxQuantity: 8 },
  },
  case: {
    code: "case",
    label: "Case",
    pluralLabel: "Cases",
    slug: "cases",
    group: "core",
    description: "Chassis: supported boards, clearances, radiator and fan support, drive bays.",
    slot: { required: "always", maxItems: 1, maxQuantity: 1 },
  },
  psu: {
    code: "psu",
    label: "Power Supply",
    pluralLabel: "Power Supplies",
    slug: "power-supplies",
    group: "core",
    description: "Wattage, efficiency, form factor and connector inventory.",
    slot: { required: "always", maxItems: 1, maxQuantity: 1 },
  },
  case_fan: {
    code: "case_fan",
    label: "Case Fans",
    pluralLabel: "Case Fans",
    slug: "case-fans",
    group: "cooling",
    description: "Additional case fans.",
    slot: { required: "never", maxItems: 4, maxQuantity: 12 },
  },
  os: {
    code: "os",
    label: "Operating System",
    pluralLabel: "Operating Systems",
    slug: "operating-systems",
    group: "software",
    description: "Operating systems and their minimum hardware requirements.",
    slot: { required: "never", maxItems: 1, maxQuantity: 1 },
  },
  monitor: {
    code: "monitor",
    label: "Monitor",
    pluralLabel: "Monitors",
    slug: "monitors",
    group: "peripheral",
    description: "Displays: resolution, refresh rate, panel, inputs.",
    slot: { required: "never", maxItems: 4, maxQuantity: 4 },
  },
  keyboard: {
    code: "keyboard",
    label: "Keyboard",
    pluralLabel: "Keyboards",
    slug: "keyboards",
    group: "peripheral",
    description: "Keyboards.",
    slot: { required: "never", maxItems: 1, maxQuantity: 1 },
  },
  mouse: {
    code: "mouse",
    label: "Mouse",
    pluralLabel: "Mice",
    slug: "mice",
    group: "peripheral",
    description: "Mice.",
    slot: { required: "never", maxItems: 1, maxQuantity: 1 },
  },
  audio: {
    code: "audio",
    label: "Headphones / Speakers",
    pluralLabel: "Audio",
    slug: "audio",
    group: "peripheral",
    description: "Headsets, headphones and speakers.",
    slot: { required: "never", maxItems: 2, maxQuantity: 1 },
  },
  accessory: {
    code: "accessory",
    label: "Accessory",
    pluralLabel: "Accessories",
    slug: "accessories",
    group: "peripheral",
    description: "Other accessories: cables, adapters, controllers.",
    slot: { required: "never", maxItems: 8, maxQuantity: 8 },
  },
};

export const CATEGORY_LIST: readonly CategoryDefinition[] = CATEGORY_CODES.map(
  (code) => CATEGORIES[code],
);

export function categoryBySlug(slug: string): CategoryDefinition | undefined {
  return CATEGORY_LIST.find((category) => category.slug === slug);
}
