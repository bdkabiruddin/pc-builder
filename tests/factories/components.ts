import type { BuildComponent, BuildSnapshot } from "@/domain/build/build";
import type { AttributeKey, AttributeValue } from "@/domain/hardware/attributes";
import type { CategoryCode } from "@/domain/hardware/categories";
import type { ComponentSnapshot, SpecFact, SpecSheet } from "@/domain/hardware/spec-sheet";

/**
 * Test factories. Every specification is explicit at the call site: there are no hidden defaults,
 * so a test reads as the exact hardware scenario it checks.
 */

type SpecInput = { [K in AttributeKey]?: AttributeValue<K> };

let counter = 0;

export function fact<T>(value: T, overrides: Partial<SpecFact<T>> = {}): SpecFact<T> {
  return {
    value,
    confidence: "high",
    verification: "verified",
    sourceKind: "manufacturer",
    ...overrides,
  };
}

export function component(
  category: CategoryCode,
  name: string,
  specs: SpecInput,
  factOverrides: Partial<SpecFact> = {},
): ComponentSnapshot {
  counter += 1;
  const sheet: Record<string, SpecFact> = {};
  for (const [key, value] of Object.entries(specs)) {
    if (value !== undefined) sheet[key] = fact(value, factOverrides);
  }
  return {
    id: `00000000-0000-4000-8000-${counter.toString().padStart(12, "0")}`,
    category,
    name,
    manufacturer: "Test Manufacturer",
    specs: sheet as SpecSheet,
  };
}

export function item(product: ComponentSnapshot, quantity = 1): BuildComponent {
  return { itemId: `${product.category}-${product.id.slice(-4)}`, quantity, product };
}

export function build(...items: (ComponentSnapshot | BuildComponent)[]): BuildSnapshot {
  return { components: items.map((entry) => ("product" in entry ? entry : item(entry))) };
}

/** A coherent, fully specified AM5 reference system used as the baseline in many tests. */
export const reference = {
  cpu: (overrides: SpecInput = {}) =>
    component("cpu", "Test Ryzen 7 9700X", {
      "cpu.vendor": "AMD",
      "cpu.family": "Ryzen 9000",
      "cpu.socket": "AM5",
      "cpu.isa": "x86-64",
      "cpu.tdp_w": 65,
      "cpu.max_power_w": 88,
      "cpu.integrated_graphics": true,
      "cpu.memory_types": ["DDR5"],
      "cpu.memory_channels": 2,
      "cpu.memory_max_gb": 192,
      "cpu.memory_max_speed_mts": 5600,
      "cpu.memory_max_speed_2dpc_mts": 3600,
      "cpu.ecc_support": true,
      "cpu.pcie_gen": 5,
      "cpu.cooler_included": false,
      ...overrides,
    }),
  board: (overrides: SpecInput = {}) =>
    component("motherboard", "Test B650 ATX", {
      "motherboard.socket": "AM5",
      "motherboard.chipset": "B650",
      "motherboard.form_factor": "ATX",
      "motherboard.cpu_support": [
        { family: "Ryzen 7000" },
        { family: "Ryzen 9000", minBios: "1.2.0.0" },
      ],
      "motherboard.bios_flashback": true,
      "motherboard.memory_type": "DDR5",
      "motherboard.memory_form_factor": "DIMM",
      "motherboard.memory_slots": 4,
      "motherboard.memory_max_gb": 192,
      "motherboard.memory_max_speed_mts": 8000,
      "motherboard.memory_ecc": false,
      "motherboard.memory_registered": false,
      "motherboard.pcie_slots": [
        { label: "PCIEX16_1", physical: "x16", lanes: 16, gen: 4, source: "cpu" },
        { label: "PCIEX16_2", physical: "x16", lanes: 4, gen: 4, source: "chipset" },
        { label: "PCIEX1_1", physical: "x1", lanes: 1, gen: 4, source: "chipset" },
      ],
      "motherboard.m2_slots": [
        {
          label: "M2_1",
          sizes: ["2280"],
          pcieGen: 5,
          pcieLanes: 4,
          sata: false,
          source: "cpu",
          disables: [],
        },
        {
          label: "M2_2",
          sizes: ["2280"],
          pcieGen: 4,
          pcieLanes: 4,
          sata: false,
          source: "chipset",
          disables: [],
        },
        {
          label: "M2_3",
          sizes: ["2280", "22110"],
          pcieGen: 4,
          pcieLanes: 4,
          sata: true,
          source: "chipset",
          disables: ["sata:3", "sata:4"],
        },
      ],
      "motherboard.sata_ports": 4,
      "motherboard.usb_c_header_count": 1,
      "motherboard.usb3_header_count": 1,
      "motherboard.fan_header_count": 6,
      "motherboard.eps_connectors": ["8", "8"],
      "motherboard.display_outputs": [
        { type: "HDMI", version: "2.1", count: 1 },
        { type: "DisplayPort", version: "1.4", count: 1 },
      ],
      "motherboard.back_connect": false,
      ...overrides,
    }),
  memory: (overrides: SpecInput = {}) =>
    component("memory", "Test DDR5-6000 2x16GB", {
      "memory.type": "DDR5",
      "memory.form_factor": "DIMM",
      "memory.module_count": 2,
      "memory.module_capacity_gb": 16,
      "memory.speed_mts": 6000,
      "memory.ecc": false,
      "memory.registered": false,
      "memory.profile": "EXPO",
      "memory.height_mm": 34,
      ...overrides,
    }),
  gpu: (overrides: SpecInput = {}) =>
    component("gpu", "Test GPU 300mm", {
      "gpu.board_power_w": 220,
      "gpu.recommended_psu_w": 650,
      "gpu.length_mm": 300,
      "gpu.slot_width": 2.5,
      "gpu.pcie_gen": 4,
      "gpu.pcie_lanes": 16,
      "gpu.pcie_8pin_count": 2,
      "gpu.pcie_6pin_count": 0,
      "gpu.12v_2x6_count": 0,
      "gpu.outputs": [
        { type: "DisplayPort", version: "1.4a", count: 3 },
        { type: "HDMI", version: "2.1", count: 1 },
      ],
      ...overrides,
    }),
  cooler: (overrides: SpecInput = {}) =>
    component("cpu_cooler", "Test Tower Cooler", {
      "cooler.type": "air",
      "cooler.sockets": ["AM4", "AM5", "LGA1700", "LGA1851"],
      "cooler.height_mm": 155,
      "cooler.fan_count": 1,
      "cooler.ram_clearance_mm": 40,
      ...overrides,
    }),
  nvme: (overrides: SpecInput = {}) =>
    component("storage", "Test NVMe Gen4 2TB", {
      "storage.type": "nvme-ssd",
      "storage.form_factor": "m2",
      "storage.m2_size": "2280",
      "storage.interface": "pcie",
      "storage.pcie_gen": 4,
      "storage.pcie_lanes": 4,
      "storage.capacity_gb": 2000,
      ...overrides,
    }),
  hdd: (overrides: SpecInput = {}) =>
    component("storage", "Test HDD 8TB", {
      "storage.type": "hdd",
      "storage.form_factor": "3.5in",
      "storage.interface": "sata",
      "storage.capacity_gb": 8000,
      ...overrides,
    }),
  pcCase: (overrides: SpecInput = {}) =>
    component("case", "Test Mid Tower", {
      "case.motherboard_form_factors": ["ATX", "Micro-ATX", "Mini-ITX"],
      "case.back_connect_support": false,
      "case.gpu_max_length_mm": 360,
      "case.expansion_slots": 7,
      "case.cpu_cooler_max_height_mm": 165,
      "case.psu_form_factors": ["ATX"],
      "case.psu_max_length_mm": 200,
      "case.radiator_support": { front: [240, 280, 360], top: [240, 280], rear: [120] },
      "case.fan_mounts": 9,
      "case.included_fan_count": 2,
      "case.drive_bays_35": 2,
      "case.drive_bays_25": 2,
      "case.front_usb_c_count": 1,
      "case.front_usb3_count": 2,
      ...overrides,
    }),
  psu: (overrides: SpecInput = {}) =>
    component("psu", "Test 850W ATX 3.1", {
      "psu.wattage_w": 850,
      "psu.form_factor": "ATX",
      "psu.atx_version": "3.1",
      "psu.length_mm": 150,
      "psu.eps_8pin_count": 2,
      "psu.pcie_8pin_count": 3,
      "psu.12v_2x6_count": 1,
      "psu.sata_count": 8,
      ...overrides,
    }),
};

/** A fully specified, fully compatible AM5 system (every rule passes on known data). */
export function compatibleSystem(): BuildSnapshot {
  return build(
    reference.cpu(),
    reference.board({ "motherboard.cpu_support": [{ family: "Ryzen 9000" }] }),
    reference.memory({ "memory.speed_mts": 5600 }),
    reference.gpu(),
    reference.cooler(),
    reference.nvme(),
    reference.pcCase(),
    reference.psu(),
  );
}
