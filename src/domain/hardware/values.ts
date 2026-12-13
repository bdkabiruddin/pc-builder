import { z } from "zod";

/**
 * Canonical value vocabularies shared across categories.
 *
 * Enumerations are deliberately closed: a typo such as "LGA 1700" vs "LGA1700" would silently
 * break socket matching, so new values require a code change (and a test) rather than free text.
 */

export const SOCKETS = [
  "AM4",
  "AM5",
  "sTRX4",
  "sWRX8",
  "sTR5",
  "SP5",
  "SP6",
  "LGA1151",
  "LGA1200",
  "LGA1700",
  "LGA1851",
  "LGA2066",
  "LGA4677",
  "LGA4710",
  "LGA7529",
] as const;
export const Socket = z.enum(SOCKETS);
export type Socket = z.infer<typeof Socket>;

export const CPU_VENDORS = ["AMD", "Intel"] as const;
export const CpuVendor = z.enum(CPU_VENDORS);

export const ISAS = ["x86-64", "arm64"] as const;
export const Isa = z.enum(ISAS);

export const MEMORY_TYPES = ["DDR3", "DDR4", "DDR5"] as const;
export const MemoryType = z.enum(MEMORY_TYPES);
export type MemoryType = z.infer<typeof MemoryType>;

export const MEMORY_FORM_FACTORS = ["DIMM", "SO-DIMM", "CAMM2"] as const;
export const MemoryFormFactor = z.enum(MEMORY_FORM_FACTORS);

export const MEMORY_PROFILES = ["XMP", "EXPO", "XMP+EXPO", "none"] as const;
export const MemoryProfile = z.enum(MEMORY_PROFILES);

export const MOTHERBOARD_FORM_FACTORS = [
  "Mini-ITX",
  "Mini-DTX",
  "Micro-ATX",
  "ATX",
  "E-ATX",
  "XL-ATX",
  "SSI-CEB",
  "SSI-EEB",
] as const;
export const MotherboardFormFactor = z.enum(MOTHERBOARD_FORM_FACTORS);
export type MotherboardFormFactor = z.infer<typeof MotherboardFormFactor>;

export const PSU_FORM_FACTORS = ["ATX", "SFX", "SFX-L", "TFX", "Flex ATX"] as const;
export const PsuFormFactor = z.enum(PSU_FORM_FACTORS);

export const PSU_EFFICIENCY_RATINGS = [
  "80 PLUS",
  "80 PLUS Bronze",
  "80 PLUS Silver",
  "80 PLUS Gold",
  "80 PLUS Platinum",
  "80 PLUS Titanium",
  "Cybenetics Bronze",
  "Cybenetics Silver",
  "Cybenetics Gold",
  "Cybenetics Platinum",
  "Cybenetics Titanium",
  "Cybenetics Diamond",
  "none",
] as const;
export const PsuEfficiency = z.enum(PSU_EFFICIENCY_RATINGS);

export const PSU_MODULARITY = ["full", "semi", "none"] as const;
export const PsuModularity = z.enum(PSU_MODULARITY);

export const PCIE_GENERATIONS = [1, 2, 3, 4, 5, 6] as const;
export const PcieGen = z.int().min(1).max(6);
export const PCIE_LANE_WIDTHS = [1, 2, 4, 8, 16] as const;
export const PcieLanes = z.literal(PCIE_LANE_WIDTHS);

export const M2_SIZES = ["2230", "2242", "2260", "2280", "22110"] as const;
export const M2Size = z.enum(M2_SIZES);
export type M2Size = z.infer<typeof M2Size>;

export const DISPLAY_CONNECTORS = [
  "HDMI",
  "DisplayPort",
  "Mini DisplayPort",
  "USB-C",
  "DVI",
  "VGA",
] as const;
export const DisplayConnector = z.enum(DISPLAY_CONNECTORS);
export type DisplayConnector = z.infer<typeof DisplayConnector>;

export const DisplayPort = z.object({
  type: DisplayConnector,
  /** Interface version as published, e.g. "2.1", "1.4a". */
  version: z.string().min(1).max(16).optional(),
  count: z.int().min(1).max(8),
});
export type DisplayPortSpec = z.infer<typeof DisplayPort>;

export const RADIATOR_SIZES = [120, 140, 240, 280, 360, 420, 480] as const;
export const RadiatorSize = z.literal(RADIATOR_SIZES);
export type RadiatorSize = (typeof RADIATOR_SIZES)[number];

/**
 * Sockets that share cooler mounting hardware, according to the platform vendors themselves:
 * AMD kept AM4 cooler mounting on AM5; Intel kept the LGA1700 mounting on LGA1851; LGA1151 and
 * LGA1200 share the 75 mm hole pattern. Used to soften (never to hide) a socket mismatch when a
 * cooler's published socket list has not caught up with a newer socket.
 */
export const COOLER_MOUNT_FAMILIES: readonly (readonly Socket[])[] = [
  ["AM4", "AM5"],
  ["LGA1700", "LGA1851"],
  ["LGA1151", "LGA1200"],
];

export function mountEquivalents(socket: Socket): readonly Socket[] {
  return (
    COOLER_MOUNT_FAMILIES.find((family) => family.includes(socket))?.filter((s) => s !== socket) ??
    []
  );
}

export const CASE_MOUNT_POSITIONS = ["front", "top", "rear", "side", "bottom"] as const;
export type CaseMountPosition = (typeof CASE_MOUNT_POSITIONS)[number];

/** Radiator lengths supported per mounting position. An absent position supports none. */
export const RadiatorSupport = z
  .object({
    front: z.array(RadiatorSize),
    top: z.array(RadiatorSize),
    rear: z.array(RadiatorSize),
    side: z.array(RadiatorSize),
    bottom: z.array(RadiatorSize),
  })
  .partial();
export type RadiatorSupport = z.infer<typeof RadiatorSupport>;

/**
 * A motherboard expansion slot.
 * `label` must match the label used in M.2 sharing references (e.g. "PCIEX16_2").
 */
export const PcieSlot = z.object({
  label: z.string().min(1).max(32),
  /** Physical slot length. */
  physical: z.enum(["x1", "x4", "x8", "x16"]),
  /** Maximum electrical lanes. */
  lanes: PcieLanes,
  gen: PcieGen,
  source: z.enum(["cpu", "chipset"]).optional(),
});
export type PcieSlot = z.infer<typeof PcieSlot>;

/**
 * Resource references used by lane-sharing data:
 *   "sata:<n>"      SATA port number n (1-based)
 *   "m2:<label>"    another M.2 slot
 *   "pcie:<label>"  a PCIe expansion slot
 */
export const SharedResource = z.string().regex(/^(sata:\d+|m2:[\w-]+|pcie:[\w-]+)$/, {
  error: 'Expected "sata:<n>", "m2:<label>" or "pcie:<label>"',
});

export const M2Slot = z.object({
  label: z.string().min(1).max(32),
  sizes: z.array(M2Size).min(1),
  /** PCIe generation of the slot; absent when the slot does not support NVMe. */
  pcieGen: PcieGen.optional(),
  pcieLanes: PcieLanes.optional(),
  /** Whether M.2 SATA drives are supported in this slot. */
  sata: z.boolean(),
  source: z.enum(["cpu", "chipset"]).optional(),
  /**
   * Resources disabled while this slot is populated.
   * `undefined` means the sharing behaviour is not documented in our data (unknown);
   * an empty array means it is documented that nothing is shared.
   */
  disables: z.array(SharedResource).optional(),
  /** PCIe slots whose lane count is reduced while this slot is populated. */
  reduces: z.array(z.object({ slot: z.string().min(1), lanes: PcieLanes })).optional(),
  /** Resources disabled only when a SATA-mode M.2 drive is installed (common on older chipsets). */
  disablesInSataMode: z.array(SharedResource).optional(),
});
export type M2Slot = z.infer<typeof M2Slot>;

export const CpuSupportEntry = z.object({
  /** CPU family as used in `cpu.family`, e.g. "Ryzen 9000". */
  family: z.string().min(1).max(64),
  /** Minimum BIOS version that supports this family, as published by the board vendor. */
  minBios: z.string().min(1).max(64).optional(),
  /**
   * True when support depends on a BIOS update whose minimum version is not recorded in our data.
   * Never omit this when unsure: an entry without minBios and without this flag means "supported
   * by every BIOS release".
   */
  biosRequirementUnknown: z.boolean().optional(),
  note: z.string().max(280).optional(),
});
export type CpuSupportEntry = z.infer<typeof CpuSupportEntry>;

export const EpsConnector = z.enum(["8", "4"]);

export const STORAGE_TYPES = ["nvme-ssd", "sata-ssd", "hdd"] as const;
export const StorageType = z.enum(STORAGE_TYPES);
export const STORAGE_FORM_FACTORS = ["m2", "2.5in", "3.5in", "u2", "aic"] as const;
export const StorageFormFactor = z.enum(STORAGE_FORM_FACTORS);
export const STORAGE_INTERFACES = ["pcie", "sata", "sas"] as const;
export const StorageInterface = z.enum(STORAGE_INTERFACES);

export const MONITOR_PANEL_TYPES = ["IPS", "VA", "TN", "OLED", "QD-OLED", "Mini-LED"] as const;
export const PanelType = z.enum(MONITOR_PANEL_TYPES);

export const PERIPHERAL_CONNECTIONS = ["wired", "wireless", "bluetooth", "multi"] as const;
export const PeripheralConnection = z.enum(PERIPHERAL_CONNECTIONS);
