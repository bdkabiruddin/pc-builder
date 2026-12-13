import { type BuildSnapshot, componentOf, componentsOf } from "../build/build";
import { getValue } from "../hardware/spec-sheet";
import type { M2Size, M2Slot, PcieSlot } from "../hardware/values";

/**
 * Expansion planner: decides where GPUs and M.2 drives go on the motherboard.
 *
 * Motherboards share PCIe lanes between M.2 slots, SATA ports and expansion slots: populating one
 * M.2 slot can disable SATA ports or another slot, or reduce a x16 slot to x8. A flat "slots ≥
 * drives" check cannot see that. The planner searches drive-to-slot assignments and picks the one
 * that (in order of priority):
 *   1. creates no conflicts (a used resource disabled by another used slot),
 *   2. leaves no M.2 drive without a slot,
 *   3. leaves enough SATA ports for SATA drives,
 *   4. keeps the most PCIe lanes for GPUs,
 *   5. gives drives the fastest link,
 *   6. prefers slots whose sharing behaviour is documented.
 */

export interface PlannerGpu {
  readonly itemId: string;
  readonly unit: number;
  readonly name: string;
  readonly lanes?: number;
  readonly gen?: number;
}

export interface PlannerM2Drive {
  readonly itemId: string;
  readonly unit: number;
  readonly name: string;
  readonly size?: M2Size;
  /** undefined when the drive's interface is unknown */
  readonly mode?: "pcie" | "sata";
  readonly gen?: number;
  readonly lanes?: number;
}

export interface PlannerInput {
  readonly pcieSlots?: readonly PcieSlot[];
  readonly m2Slots?: readonly M2Slot[];
  readonly sataPorts?: number;
  readonly gpus: readonly PlannerGpu[];
  readonly m2Drives: readonly PlannerM2Drive[];
  readonly sataDriveCount: number;
}

export interface GpuPlacement {
  readonly gpu: PlannerGpu;
  readonly slot: PcieSlot | null;
  /** Electrical lanes available after lane sharing; null if unplaced or unknown. */
  readonly lanes: number | null;
  readonly disabled: boolean;
}

export interface M2Placement {
  readonly drive: PlannerM2Drive;
  readonly slot: M2Slot | null;
  readonly linkGen?: number;
  readonly linkLanes?: number;
}

export interface ExpansionPlan {
  readonly known: {
    readonly pcieSlots: boolean;
    readonly m2Slots: boolean;
    readonly sataPorts: boolean;
  };
  readonly gpuPlacements: readonly GpuPlacement[];
  readonly m2Placements: readonly M2Placement[];
  readonly disabledResources: readonly string[];
  readonly conflicts: readonly string[];
  readonly sataPortsAvailable: number | null;
  readonly sataShortfall: number | null;
  /** Labels of populated M.2 slots whose lane sharing is not documented in our data. */
  readonly undocumentedSharing: readonly string[];
  /** False when the search hit its node budget and returned the best plan found so far. */
  readonly exhaustive: boolean;
}

const NODE_BUDGET = 200_000;

function slotAccepts(slot: M2Slot, drive: PlannerM2Drive): boolean {
  if (drive.size && !slot.sizes.includes(drive.size)) return false;
  if (drive.mode === "pcie") return slot.pcieGen !== undefined;
  if (drive.mode === "sata") return slot.sata;
  // Unknown interface: any slot that supports at least one mode is a candidate.
  return slot.pcieGen !== undefined || slot.sata;
}

interface Evaluation {
  readonly score: readonly number[];
  readonly disabled: Set<string>;
  readonly conflicts: string[];
  readonly gpuPlacements: GpuPlacement[];
  readonly sataAvailable: number | null;
  readonly sataShortfall: number | null;
  readonly undocumented: string[];
}

function evaluateAssignment(
  input: PlannerInput,
  assignment: readonly (M2Slot | null)[],
): Evaluation {
  const disabled = new Set<string>();
  const reductions = new Map<string, number>();
  const undocumented: string[] = [];

  assignment.forEach((slot, index) => {
    if (!slot) return;
    const drive = input.m2Drives[index];
    if (slot.disables === undefined) undocumented.push(slot.label);
    for (const resource of slot.disables ?? []) disabled.add(resource);
    if (drive?.mode === "sata")
      for (const resource of slot.disablesInSataMode ?? []) disabled.add(resource);
    for (const reduction of slot.reduces ?? []) {
      const current = reductions.get(reduction.slot);
      reductions.set(
        reduction.slot,
        current === undefined ? reduction.lanes : Math.min(current, reduction.lanes),
      );
    }
  });

  const conflicts: string[] = [];
  assignment.forEach((slot) => {
    if (slot && disabled.has(`m2:${slot.label}`)) {
      conflicts.push(
        `M.2 slot ${slot.label} is disabled when another populated M.2 slot is in use.`,
      );
    }
  });

  // GPUs go into x16-length slots in board order; the first is the primary (CPU) slot.
  const x16Slots = (input.pcieSlots ?? []).filter((slot) => slot.physical === "x16");
  let gpuLaneLoss = 0;
  const gpuPlacements: GpuPlacement[] = input.gpus.map((gpu, index) => {
    const slot = input.pcieSlots ? (x16Slots[index] ?? null) : null;
    if (!slot) return { gpu, slot: null, lanes: null, disabled: false };
    const isDisabled = disabled.has(`pcie:${slot.label}`);
    if (isDisabled)
      conflicts.push(
        `PCIe slot ${slot.label} (needed for ${gpu.name}) is disabled by M.2 lane sharing.`,
      );
    const reduced = reductions.get(slot.label);
    const lanes = isDisabled
      ? 0
      : reduced !== undefined
        ? Math.min(reduced, slot.lanes)
        : slot.lanes;
    gpuLaneLoss += slot.lanes - lanes;
    return { gpu, slot, lanes, disabled: isDisabled };
  });

  let sataAvailable: number | null = null;
  let sataShortfall: number | null = null;
  if (input.sataPorts !== undefined) {
    let lost = 0;
    for (let port = 1; port <= input.sataPorts; port += 1)
      if (disabled.has(`sata:${port}`)) lost += 1;
    sataAvailable = input.sataPorts - lost;
    sataShortfall = Math.max(0, input.sataDriveCount - sataAvailable);
  }

  let performance = 0;
  let unassigned = 0;
  assignment.forEach((slot, index) => {
    const drive = input.m2Drives[index];
    if (!drive) return;
    if (!slot) {
      unassigned += 1;
      return;
    }
    if (drive.mode === "pcie" && slot.pcieGen !== undefined) {
      const gen = Math.min(drive.gen ?? slot.pcieGen, slot.pcieGen);
      const lanes = Math.min(drive.lanes ?? slot.pcieLanes ?? 4, slot.pcieLanes ?? 4);
      performance += gen * lanes;
    }
  });

  return {
    score: [
      conflicts.length,
      unassigned,
      sataShortfall ?? 0,
      gpuLaneLoss,
      -performance,
      undocumented.length,
    ],
    disabled,
    conflicts,
    gpuPlacements,
    sataAvailable,
    sataShortfall,
    undocumented,
  };
}

function better(a: readonly number[], b: readonly number[]): boolean {
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    if (left !== right) return left < right;
  }
  return false;
}

export function planExpansion(input: PlannerInput): ExpansionPlan {
  const slots = input.m2Slots ?? [];
  const assignment: (M2Slot | null)[] = input.m2Drives.map(() => null);
  const used = new Set<number>();
  let best: { assignment: (M2Slot | null)[]; evaluation: Evaluation } | null = null;
  let nodes = 0;
  let exhaustive = true;

  const search = (index: number): void => {
    if (nodes >= NODE_BUDGET) {
      exhaustive = false;
      return;
    }
    nodes += 1;
    if (index === input.m2Drives.length) {
      const evaluation = evaluateAssignment(input, assignment);
      if (!best || better(evaluation.score, best.evaluation.score)) {
        best = { assignment: [...assignment], evaluation };
      }
      return;
    }
    const drive = input.m2Drives[index];
    if (!drive) return;
    slots.forEach((slot, slotIndex) => {
      if (used.has(slotIndex) || !slotAccepts(slot, drive)) return;
      used.add(slotIndex);
      assignment[index] = slot;
      search(index + 1);
      assignment[index] = null;
      used.delete(slotIndex);
    });
    // Leaving the drive unassigned is always an option (scored as a failure).
    search(index + 1);
  };

  search(0);
  const chosen = best ?? { assignment, evaluation: evaluateAssignment(input, assignment) };

  const m2Placements: M2Placement[] = input.m2Drives.map((drive, index) => {
    const slot = chosen.assignment[index] ?? null;
    if (!slot) return { drive, slot: null };
    if (drive.mode === "pcie" && slot.pcieGen !== undefined) {
      return {
        drive,
        slot,
        linkGen: Math.min(drive.gen ?? slot.pcieGen, slot.pcieGen),
        linkLanes: Math.min(drive.lanes ?? slot.pcieLanes ?? 4, slot.pcieLanes ?? 4),
      };
    }
    return { drive, slot };
  });

  return {
    known: {
      pcieSlots: input.pcieSlots !== undefined,
      m2Slots: input.m2Slots !== undefined,
      sataPorts: input.sataPorts !== undefined,
    },
    gpuPlacements: chosen.evaluation.gpuPlacements,
    m2Placements,
    disabledResources: [...chosen.evaluation.disabled].sort(),
    conflicts: chosen.evaluation.conflicts,
    sataPortsAvailable: chosen.evaluation.sataAvailable,
    sataShortfall: chosen.evaluation.sataShortfall,
    undocumentedSharing: chosen.evaluation.undocumented,
    exhaustive,
  };
}

/** Collects planner input from a build. Drives with an unknown form factor are excluded here and
 *  reported by the storage rules instead. */
export function planBuildExpansion(build: BuildSnapshot): ExpansionPlan {
  const board = componentOf(build, "motherboard");
  const gpus: PlannerGpu[] = [];
  for (const gpu of componentsOf(build, "gpu")) {
    for (let unit = 0; unit < gpu.quantity; unit += 1) {
      gpus.push({
        itemId: gpu.itemId,
        unit,
        name: gpu.product.name,
        lanes: getValue(gpu.product, "gpu.pcie_lanes"),
        gen: getValue(gpu.product, "gpu.pcie_gen"),
      });
    }
  }

  const m2Drives: PlannerM2Drive[] = [];
  let sataDriveCount = 0;
  for (const drive of componentsOf(build, "storage")) {
    const formFactor = getValue(drive.product, "storage.form_factor");
    const iface = getValue(drive.product, "storage.interface");
    for (let unit = 0; unit < drive.quantity; unit += 1) {
      if (formFactor === "m2") {
        m2Drives.push({
          itemId: drive.itemId,
          unit,
          name: drive.product.name,
          size: getValue(drive.product, "storage.m2_size"),
          mode: iface === "pcie" ? "pcie" : iface === "sata" ? "sata" : undefined,
          gen: getValue(drive.product, "storage.pcie_gen"),
          lanes: getValue(drive.product, "storage.pcie_lanes"),
        });
      } else if ((formFactor === "2.5in" || formFactor === "3.5in") && iface === "sata") {
        sataDriveCount += 1;
      }
    }
  }

  return planExpansion({
    pcieSlots: board ? getValue(board.product, "motherboard.pcie_slots") : undefined,
    m2Slots: board ? getValue(board.product, "motherboard.m2_slots") : undefined,
    sataPorts: board ? getValue(board.product, "motherboard.sata_ports") : undefined,
    gpus,
    m2Drives,
    sataDriveCount,
  });
}
