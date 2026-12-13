import { type BuildSnapshot, componentOf, componentsOf } from "../build/build";
import type { CategoryCode } from "../hardware/categories";
import { effectiveConfidence, getFact, getValue } from "../hardware/spec-sheet";
import { type Confidence, weakestConfidence } from "../shared/confidence";

/**
 * Power model.
 *
 * Basis of each line:
 *  - "spec":    taken directly from a specification (GPU board power, CPU max package power)
 *  - "derived": computed from a related specification using a documented vendor formula
 *  - "modeled": a typical value for the component class from the versioned model below
 *
 * Modeled values are engineering estimates for components whose draw is small and rarely
 * published. They are versioned so that changes are auditable, and every estimate that uses
 * them is labelled accordingly.
 */
export const POWER_MODEL = {
  version: "2026.12-1",
  motherboardW: 40,
  memoryModuleW: { DDR3: 3, DDR4: 4, DDR5: 6 },
  nvmeW: 7,
  nvmeGen5W: 11,
  sataSsdW: 4,
  hddW: 9,
  fanW: 3,
  pumpW: 5,
  usbPeripheralsW: 10,
  /** AMD defines PPT = 1.35 × TDP for AM4/AM5 desktop processors at stock settings. */
  amdPptFactor: 1.35,
  amdPptSockets: ["AM4", "AM5"] as readonly string[],
  /** Sustained-load headroom applied for the PSU recommendation. */
  psuHeadroomFactor: 1.25,
  psuRoundingW: 50,
} as const;

export type PowerModel = typeof POWER_MODEL;
export type PowerBasis = "spec" | "derived" | "modeled";

export interface PowerLine {
  readonly itemId?: string;
  readonly category: CategoryCode | "platform";
  readonly label: string;
  readonly quantity: number;
  /** Per-unit watts; null when unknown. */
  readonly unitWatts: number | null;
  readonly totalWatts: number | null;
  readonly basis: PowerBasis | null;
  readonly note?: string;
  readonly confidence: Confidence;
}

export interface PowerEstimate {
  readonly modelVersion: string;
  readonly lines: readonly PowerLine[];
  /** Sum of all lines; null if any significant line is unknown. */
  readonly sustainedW: number | null;
  /** Sum of the lines that are known (always available, for display). */
  readonly knownW: number;
  readonly unknownLines: readonly PowerLine[];
  /** Recommended PSU capacity from the estimate; null when sustainedW is unknown. */
  readonly recommendedPsuW: number | null;
  /** Highest PSU recommendation published by a selected GPU's vendor, if any. */
  readonly gpuVendorRecommendationW: number | null;
  readonly confidence: Confidence;
}

function roundUp(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

function cpuLine(build: BuildSnapshot, model: PowerModel): PowerLine | null {
  const cpu = componentOf(build, "cpu");
  if (!cpu) return null;
  const base = {
    itemId: cpu.itemId,
    category: "cpu" as const,
    label: cpu.product.name,
    quantity: 1,
  };
  const max = getFact(cpu.product, "cpu.max_power_w");
  if (max) {
    return {
      ...base,
      unitWatts: max.value,
      totalWatts: max.value,
      basis: "spec",
      note: "Maximum package power (PPT / PL2) at stock settings.",
      confidence: effectiveConfidence(max),
    };
  }
  const tdp = getFact(cpu.product, "cpu.tdp_w");
  const vendor = getValue(cpu.product, "cpu.vendor");
  const socket = getValue(cpu.product, "cpu.socket");
  if (tdp && vendor === "AMD" && socket && model.amdPptSockets.includes(socket)) {
    const watts = Math.round(tdp.value * model.amdPptFactor);
    return {
      ...base,
      unitWatts: watts,
      totalWatts: watts,
      basis: "derived",
      note: `Derived from TDP ${tdp.value} W × ${model.amdPptFactor} (AMD's PPT definition for ${socket}).`,
      confidence: weakestConfidence([effectiveConfidence(tdp), "medium"]),
    };
  }
  return {
    ...base,
    unitWatts: null,
    totalWatts: null,
    basis: null,
    note: "Maximum package power is unknown and cannot be derived reliably for this CPU.",
    confidence: "low",
  };
}

function gpuLines(build: BuildSnapshot): PowerLine[] {
  return componentsOf(build, "gpu").map((gpu) => {
    const power = getFact(gpu.product, "gpu.board_power_w");
    const base = {
      itemId: gpu.itemId,
      category: "gpu" as const,
      label: gpu.product.name,
      quantity: gpu.quantity,
    };
    if (!power) {
      return {
        ...base,
        unitWatts: null,
        totalWatts: null,
        basis: null,
        note: "Board power is unknown.",
        confidence: "low" as const,
      };
    }
    return {
      ...base,
      unitWatts: power.value,
      totalWatts: power.value * gpu.quantity,
      basis: "spec" as const,
      note: "Total board power at stock settings. Short transient spikes can exceed this.",
      confidence: effectiveConfidence(power),
    };
  });
}

function modeledLine(
  category: PowerLine["category"],
  label: string,
  quantity: number,
  unitWatts: number,
  note: string,
  itemId?: string,
): PowerLine {
  return {
    itemId,
    category,
    label,
    quantity,
    unitWatts,
    totalWatts: unitWatts * quantity,
    basis: "modeled",
    note,
    confidence: "medium",
  };
}

export function estimatePower(
  build: BuildSnapshot,
  model: PowerModel = POWER_MODEL,
): PowerEstimate {
  const lines: PowerLine[] = [];

  const cpu = cpuLine(build, model);
  if (cpu) lines.push(cpu);
  lines.push(...gpuLines(build));

  const motherboard = componentOf(build, "motherboard");
  if (motherboard) {
    lines.push(
      modeledLine(
        "motherboard",
        motherboard.product.name,
        1,
        model.motherboardW,
        "Typical board, chipset and VRM losses.",
        motherboard.itemId,
      ),
    );
  }

  for (const kit of componentsOf(build, "memory")) {
    const modules = (getValue(kit.product, "memory.module_count") ?? 1) * kit.quantity;
    const type = getValue(kit.product, "memory.type") ?? "DDR5";
    lines.push(
      modeledLine(
        "memory",
        kit.product.name,
        modules,
        model.memoryModuleW[type],
        `Typical ${type} module draw.`,
        kit.itemId,
      ),
    );
  }

  for (const drive of componentsOf(build, "storage")) {
    const type = getValue(drive.product, "storage.type");
    const gen = getValue(drive.product, "storage.pcie_gen");
    const watts =
      type === "hdd"
        ? model.hddW
        : type === "sata-ssd"
          ? model.sataSsdW
          : gen !== undefined && gen >= 5
            ? model.nvmeGen5W
            : model.nvmeW;
    lines.push(
      modeledLine(
        "storage",
        drive.product.name,
        drive.quantity,
        watts,
        "Typical active draw for this drive class.",
        drive.itemId,
      ),
    );
  }

  const cooler = componentOf(build, "cpu_cooler");
  if (cooler) {
    const fans = getValue(cooler.product, "cooler.fan_count") ?? 0;
    const isLiquid = getValue(cooler.product, "cooler.type") === "liquid";
    const watts = fans * model.fanW + (isLiquid ? model.pumpW : 0);
    if (watts > 0) {
      lines.push(
        modeledLine(
          "cpu_cooler",
          cooler.product.name,
          1,
          watts,
          isLiquid ? "Fans and pump." : "Fans.",
          cooler.itemId,
        ),
      );
    }
  }

  const pc = componentOf(build, "case");
  const includedFans = pc ? (getValue(pc.product, "case.included_fan_count") ?? 0) : 0;
  if (pc && includedFans > 0) {
    lines.push(
      modeledLine(
        "case",
        `${pc.product.name} (included fans)`,
        includedFans,
        model.fanW,
        "Typical fan draw.",
        pc.itemId,
      ),
    );
  }
  for (const fanPack of componentsOf(build, "case_fan")) {
    const perPack = getValue(fanPack.product, "fan.pack_count") ?? 1;
    lines.push(
      modeledLine(
        "case_fan",
        fanPack.product.name,
        perPack * fanPack.quantity,
        model.fanW,
        "Typical fan draw.",
        fanPack.itemId,
      ),
    );
  }

  if (build.components.length > 0) {
    lines.push(
      modeledLine(
        "platform",
        "USB devices and peripherals",
        1,
        model.usbPeripheralsW,
        "Allowance for keyboard, mouse and other USB devices.",
      ),
    );
  }

  const unknownLines = lines.filter((line) => line.totalWatts === null);
  const knownW = lines.reduce((sum, line) => sum + (line.totalWatts ?? 0), 0);
  const sustainedW = unknownLines.length > 0 ? null : knownW;

  const gpuRecommendations = componentsOf(build, "gpu")
    .map((gpu) => getValue(gpu.product, "gpu.recommended_psu_w"))
    .filter((value): value is number => value !== undefined);
  const gpuVendorRecommendationW =
    gpuRecommendations.length > 0 ? Math.max(...gpuRecommendations) : null;

  const recommendedPsuW =
    sustainedW === null ? null : roundUp(sustainedW * model.psuHeadroomFactor, model.psuRoundingW);

  return {
    modelVersion: model.version,
    lines,
    sustainedW,
    knownW,
    unknownLines,
    recommendedPsuW,
    gpuVendorRecommendationW,
    confidence: weakestConfidence(lines.map((line) => line.confidence)),
  };
}
