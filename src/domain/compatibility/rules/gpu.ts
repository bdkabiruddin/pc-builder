import { REFERENCES } from "../references";
import { componentRef, defineRule } from "../rule";
import type { Finding } from "../types";

export const gpuCaseLengthRule = defineRule({
  id: "gpu.case-length",
  version: 1,
  group: "gpu",
  title: "Graphics card fits the case (length)",
  description:
    "Card length must not exceed the case's maximum GPU length. Very small margins are flagged because cables and front fans/radiators reduce usable space.",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: { tightMarginMm: 10 },
  evaluate(ctx) {
    const pc = ctx.one("case");
    const gpus = ctx.all("gpu");
    if (!pc || gpus.length === 0) return null;
    return gpus.map((gpu): Finding => {
      const result = ctx.read({
        length: [gpu, "gpu.length_mm"],
        max: [pc, "case.gpu_max_length_mm"],
      });
      if (!result.known) return ctx.unknown("GPU length clearance unverified", [gpu, pc], result);
      const { length, max } = result.values;
      const affected = [componentRef(gpu), componentRef(pc)];
      const margin = max - length;
      if (margin < 0) {
        return ctx.outcome({
          status: "incompatible",
          title: "Graphics card is too long for the case",
          explanation: `${gpu.product.name} is ${length} mm long; ${pc.product.name} fits cards up to ${max} mm (${Math.abs(margin)} mm short).`,
          resolution: "Choose a shorter card or a case with more GPU clearance.",
          affected,
          evidence: result.evidence,
        });
      }
      if (margin < ctx.params.tightMarginMm) {
        return ctx.outcome({
          status: "attention",
          title: `Tight GPU fit (${margin} mm spare)`,
          explanation: `${gpu.product.name} (${length} mm) fits within the ${max} mm limit with only ${margin} mm to spare. Front fans, a front radiator or power cables can consume this clearance.`,
          resolution: "Check the case manual for clearance with front-mounted fans or radiators.",
          affected,
          evidence: result.evidence,
        });
      }
      return ctx.outcome({
        status: "compatible",
        title: `GPU length fits (${margin} mm spare)`,
        explanation: `${gpu.product.name} is ${length} mm long; the case fits up to ${max} mm.`,
        affected,
        evidence: result.evidence,
      });
    });
  },
});

export const gpuCaseSlotsRule = defineRule({
  id: "gpu.case-slots",
  version: 1,
  group: "gpu",
  title: "Graphics card thickness vs. case expansion slots",
  description:
    "A card occupying N slots needs at least N expansion slot openings; height is checked when the case publishes a limit.",
  severity: "major",
  references: [REFERENCES.pcieCem, REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const pc = ctx.one("case");
    const gpus = ctx.all("gpu");
    if (!pc || gpus.length === 0) return null;
    const findings: Finding[] = [];
    for (const gpu of gpus) {
      const result = ctx.read({
        width: [gpu, "gpu.slot_width"],
        slots: [pc, "case.expansion_slots"],
      });
      const affected = [componentRef(gpu), componentRef(pc)];
      if (!result.known) {
        findings.push(ctx.unknown("GPU thickness clearance unverified", [gpu, pc], result));
      } else {
        const needed = Math.ceil(result.values.width);
        if (needed > result.values.slots) {
          findings.push(
            ctx.outcome({
              status: "incompatible",
              title: "Card is thicker than the case's expansion slots",
              explanation: `${gpu.product.name} occupies ${result.values.width} slots (${needed} openings); ${pc.product.name} has ${result.values.slots} expansion slots.`,
              resolution: "Choose a slimmer card or a case with more expansion slots.",
              affected,
              evidence: result.evidence,
            }),
          );
        } else {
          findings.push(
            ctx.outcome({
              status: "compatible",
              title: `${result.values.width}-slot card fits`,
              explanation: `${gpu.product.name} needs ${needed} slot openings; the case has ${result.values.slots}.`,
              affected,
              evidence: result.evidence,
            }),
          );
        }
      }

      const maxHeight = ctx.optional(pc, "case.gpu_max_height_mm");
      if (maxHeight) {
        const height = ctx.read({ height: [gpu, "gpu.height_mm"] });
        if (!height.known) {
          findings.push(
            ctx.unknown("GPU height clearance unverified", [gpu, pc], {
              missing: height.missing,
              evidence: [maxHeight.evidence],
            }),
          );
        } else if (height.values.height > maxHeight.value) {
          findings.push(
            ctx.outcome({
              status: "incompatible",
              title: "Graphics card is too tall for the case",
              explanation: `${gpu.product.name} is ${height.values.height} mm tall; ${pc.product.name} allows up to ${maxHeight.value} mm.`,
              resolution: "Choose a lower-profile card.",
              affected,
              evidence: [...height.evidence, maxHeight.evidence],
            }),
          );
        }
      }
    }
    return findings;
  },
});

export const gpuBoardSlotRule = defineRule({
  id: "gpu.board-slot",
  version: 1,
  group: "gpu",
  title: "PCIe slot available for each graphics card",
  description:
    "Each card needs a x16-length slot. The effective link (generation × lanes) is the minimum of card, slot and CPU, after lane sharing with M.2 drives.",
  severity: "major",
  references: [REFERENCES.pcieCem, REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const board = ctx.one("motherboard");
    const gpus = ctx.all("gpu");
    if (!board || gpus.length === 0) return null;
    const slots = ctx.read({ slots: [board, "motherboard.pcie_slots"] });
    if (!slots.known)
      return ctx.unknown("PCIe slot availability unverified", [board, ...gpus], slots);
    const cpu = ctx.one("cpu");
    const cpuGen = cpu ? ctx.optional(cpu, "cpu.pcie_gen") : undefined;

    return ctx.expansion.gpuPlacements.map((placement): Finding => {
      const gpu = gpus.find((candidate) => candidate.itemId === placement.gpu.itemId) ?? gpus[0]!;
      const affected = [componentRef(gpu), componentRef(board)];
      const unitLabel = gpu.quantity > 1 ? ` (card ${placement.gpu.unit + 1})` : "";
      if (!placement.slot) {
        return ctx.outcome({
          status: "incompatible",
          title: `No x16 slot left for ${gpu.product.name}${unitLabel}`,
          explanation: `${board.product.name} does not have enough x16-length PCIe slots for all selected graphics cards.`,
          resolution: "Reduce the number of graphics cards or choose a board with more x16 slots.",
          affected,
          evidence: slots.evidence,
        });
      }
      if (placement.disabled) {
        return ctx.outcome({
          status: "incompatible",
          title: `Slot ${placement.slot.label} disabled by M.2 lane sharing`,
          explanation: `The slot for ${gpu.product.name}${unitLabel} is disabled when certain M.2 slots are populated, and no alternative drive arrangement avoids it.`,
          resolution: "Use fewer M.2 drives or a board with dedicated lanes.",
          affected,
          evidence: slots.evidence,
        });
      }
      const gpuGen = ctx.optional(gpu, "gpu.pcie_gen");
      const gpuLanes = ctx.optional(gpu, "gpu.pcie_lanes");
      const evidence = [
        ...slots.evidence,
        ...(gpuGen ? [gpuGen.evidence] : []),
        ...(gpuLanes ? [gpuLanes.evidence] : []),
        ...(cpuGen ? [cpuGen.evidence] : []),
      ];
      if (!gpuGen || !gpuLanes) {
        return ctx.outcome({
          status: "unknown",
          title: `Placed in ${placement.slot.label}; link speed unverified`,
          explanation: `${gpu.product.name}${unitLabel} fits ${placement.slot.label}, but the card's PCIe interface is not in our data, so the link speed cannot be determined.`,
          affected,
          evidence,
          missing: [],
          severity: "minor",
        });
      }
      const slotGen =
        placement.slot.source === "cpu" && cpuGen
          ? Math.min(cpuGen.value, placement.slot.gen)
          : placement.slot.gen;
      const linkGen = Math.min(gpuGen.value, slotGen);
      const linkLanes = Math.min(gpuLanes.value, placement.lanes ?? placement.slot.lanes);
      const full = linkGen === gpuGen.value && linkLanes === gpuLanes.value;
      if (full) {
        return ctx.outcome({
          status: "compatible",
          title: `PCIe ${linkGen}.0 x${linkLanes} in ${placement.slot.label}`,
          explanation: `${gpu.product.name}${unitLabel} runs at its full PCIe ${gpuGen.value}.0 x${gpuLanes.value} link.`,
          affected,
          evidence,
        });
      }
      return ctx.outcome({
        status: "limited",
        title: `Runs at PCIe ${linkGen}.0 x${linkLanes} (card supports ${gpuGen.value}.0 x${gpuLanes.value})`,
        explanation: `${placement.slot.label} provides a narrower or older link than ${gpu.product.name}${unitLabel} supports. The impact depends on the card and workload; it is largest for cards with fewer lanes and when VRAM is exhausted.`,
        resolution:
          "Acceptable for most uses; choose a board/CPU with a newer or wider primary slot if bandwidth matters.",
        affected,
        evidence,
      });
    });
  },
});

export const displayOutputRule = defineRule({
  id: "display.output",
  version: 1,
  group: "display",
  title: "System has a display output",
  description:
    "Without a graphics card, the CPU must have integrated graphics and the motherboard must have video outputs.",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const cpu = ctx.one("cpu");
    if (!cpu || ctx.all("gpu").length > 0) return null;
    const igpu = ctx.read({ igpu: [cpu, "cpu.integrated_graphics"] });
    if (!igpu.known) return ctx.unknown("Display output unverified", [cpu], igpu);
    if (!igpu.values.igpu) {
      return ctx.outcome({
        status: "incompatible",
        title: "No display output: add a graphics card",
        explanation: `${cpu.product.name} has no integrated graphics, and no graphics card is selected, so a monitor cannot be connected.`,
        resolution: "Add a graphics card, or choose a CPU with integrated graphics.",
        affected: [componentRef(cpu)],
        evidence: igpu.evidence,
      });
    }
    const board = ctx.one("motherboard");
    if (!board) return null;
    const outputs = ctx.read({ outputs: [board, "motherboard.display_outputs"] });
    if (!outputs.known)
      return ctx.unknown("Motherboard video outputs unverified", [cpu, board], {
        missing: outputs.missing,
        evidence: igpu.evidence,
      });
    const evidence = [...igpu.evidence, ...outputs.evidence];
    if (outputs.values.outputs.length === 0) {
      return ctx.outcome({
        status: "incompatible",
        title: "Motherboard has no video outputs",
        explanation: `${cpu.product.name} has integrated graphics, but ${board.product.name} has no rear display outputs to use it.`,
        resolution: "Add a graphics card or choose a board with HDMI/DisplayPort outputs.",
        affected: [componentRef(cpu), componentRef(board)],
        evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: "Integrated graphics with board outputs",
      explanation: `Displays connect to ${board.product.name}'s rear outputs using ${cpu.product.name}'s integrated graphics.`,
      affected: [componentRef(cpu), componentRef(board)],
      evidence,
    });
  },
});
