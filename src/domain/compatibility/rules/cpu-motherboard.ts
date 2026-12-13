import { REFERENCES } from "../references";
import { componentRef, defineRule } from "../rule";

export const cpuSocketRule = defineRule({
  id: "cpu.socket",
  version: 1,
  group: "cpu-motherboard",
  title: "CPU socket matches motherboard",
  description: "The CPU package must physically match the motherboard socket.",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const cpu = ctx.one("cpu");
    const board = ctx.one("motherboard");
    if (!cpu || !board) return null;
    const result = ctx.read({
      cpuSocket: [cpu, "cpu.socket"],
      boardSocket: [board, "motherboard.socket"],
    });
    if (!result.known)
      return ctx.unknown("CPU socket compatibility unverified", [cpu, board], result);
    const { cpuSocket, boardSocket } = result.values;
    const affected = [componentRef(cpu), componentRef(board)];
    if (cpuSocket === boardSocket) {
      return ctx.outcome({
        status: "compatible",
        title: `Socket ${cpuSocket} matches`,
        explanation: `${cpu.product.name} uses socket ${cpuSocket}, which matches the motherboard.`,
        affected,
        evidence: result.evidence,
      });
    }
    return ctx.outcome({
      status: "incompatible",
      title: "CPU socket does not match motherboard",
      explanation: `${cpu.product.name} requires socket ${cpuSocket}, but ${board.product.name} has socket ${boardSocket}. The CPU cannot be installed.`,
      resolution: `Choose a motherboard with socket ${cpuSocket}, or a CPU for socket ${boardSocket}.`,
      affected,
      evidence: result.evidence,
    });
  },
});

export const cpuBoardSupportRule = defineRule({
  id: "cpu.board-support",
  version: 1,
  group: "cpu-motherboard",
  title: "Motherboard supports this CPU family and BIOS",
  description:
    "A matching socket is not enough: the CPU family must be on the board's support list, and some families need a minimum BIOS version.",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const cpu = ctx.one("cpu");
    const board = ctx.one("motherboard");
    if (!cpu || !board) return null;
    // Socket mismatches are reported by cpu.socket; support lists are only meaningful on a match.
    const sockets = ctx.read({
      cpuSocket: [cpu, "cpu.socket"],
      boardSocket: [board, "motherboard.socket"],
    });
    if (sockets.known && sockets.values.cpuSocket !== sockets.values.boardSocket) return null;

    const result = ctx.read({
      family: [cpu, "cpu.family"],
      support: [board, "motherboard.cpu_support"],
    });
    if (!result.known)
      return ctx.unknown("CPU support on this motherboard unverified", [cpu, board], result);
    const { family, support } = result.values;
    const affected = [componentRef(cpu), componentRef(board)];
    const entry = support.find(
      (candidate) => candidate.family.toLowerCase() === family.toLowerCase(),
    );

    if (!entry) {
      return ctx.outcome({
        status: "incompatible",
        title: `${family} is not on the board's CPU support list`,
        explanation: `${board.product.name} lists support for: ${support.map((item) => item.family).join(", ")}. ${family} processors are not listed, so the board may not boot with this CPU.`,
        resolution:
          "Check the manufacturer's latest CPU support list (support can be added by BIOS updates), or choose a board that lists this CPU family.",
        affected,
        evidence: result.evidence,
      });
    }

    if (entry.biosRequirementUnknown && !entry.minBios) {
      const flashbackInfo = ctx.read({ flashback: [board, "motherboard.bios_flashback"] });
      const canFlash = flashbackInfo.known && flashbackInfo.values.flashback;
      return ctx.outcome({
        status: canFlash ? "limited" : "attention",
        title: canFlash
          ? "BIOS update may be required (flashback available)"
          : "BIOS update may be required",
        explanation: `${board.product.name} supports ${family} processors with a BIOS update, but the minimum BIOS version is not recorded in our data.${
          canFlash
            ? " The board supports BIOS flashback, so it can be updated without a compatible CPU."
            : ""
        }`,
        resolution:
          "Check the manufacturer's CPU support list for the minimum BIOS version and confirm the shipped version with the seller.",
        affected,
        evidence: [...result.evidence, ...flashbackInfo.evidence],
        missing: flashbackInfo.known ? [] : flashbackInfo.missing,
      });
    }

    if (!entry.minBios) {
      return ctx.outcome({
        status: "compatible",
        title: `${family} supported`,
        explanation: `${board.product.name} lists ${family} processors as supported${entry.note ? ` (${entry.note})` : ""}.`,
        affected,
        evidence: result.evidence,
      });
    }

    const flashback = ctx.read({ flashback: [board, "motherboard.bios_flashback"] });
    const evidence = [...result.evidence, ...flashback.evidence];
    if (flashback.known && flashback.values.flashback) {
      return ctx.outcome({
        status: "limited",
        title: `Requires BIOS ${entry.minBios} or newer (flashback available)`,
        explanation: `${family} support was added in BIOS ${entry.minBios}. Boards in stock may ship with an older version. ${board.product.name} supports BIOS flashback, so it can be updated from a USB drive without a compatible CPU.`,
        resolution: `Before first boot, check the BIOS version and update to ${entry.minBios} or newer using BIOS flashback if needed.`,
        affected,
        evidence,
      });
    }
    return ctx.outcome({
      status: "attention",
      title: `Requires BIOS ${entry.minBios} or newer`,
      explanation: `${family} support was added in BIOS ${entry.minBios}. ${
        flashback.known
          ? `${board.product.name} does not support BIOS flashback, so updating an older BIOS requires a CPU the old BIOS already supports.`
          : "It is unknown whether this board supports BIOS flashback (updating without a CPU)."
      }`,
      resolution:
        "Ask the seller to confirm the shipped BIOS version or to update it, or choose a board with BIOS flashback.",
      affected,
      evidence,
      missing: flashback.known ? [] : flashback.missing,
    });
  },
});

export const cpuBoardPowerLimitRule = defineRule({
  id: "cpu.board-power-limit",
  version: 1,
  group: "cpu-motherboard",
  title: "CPU within the board's published power limit",
  description:
    "Some boards (often compact or entry-level) publish a maximum supported CPU TDP. Only evaluated when the manufacturer publishes such a limit.",
  severity: "major",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const cpu = ctx.one("cpu");
    const board = ctx.one("motherboard");
    if (!cpu || !board) return null;
    const limit = ctx.optional(board, "motherboard.max_cpu_tdp_w");
    if (!limit) return null;
    const result = ctx.read({ tdp: [cpu, "cpu.tdp_w"] });
    if (!result.known)
      return ctx.unknown("CPU power vs. board limit unverified", [cpu, board], result);
    const evidence = [...result.evidence, limit.evidence];
    const affected = [componentRef(cpu), componentRef(board)];
    if (result.values.tdp <= limit.value) {
      return ctx.outcome({
        status: "compatible",
        title: "CPU TDP within board limit",
        explanation: `${cpu.product.name} (${result.values.tdp} W TDP) is within the ${limit.value} W limit published for ${board.product.name}.`,
        affected,
        evidence,
      });
    }
    return ctx.outcome({
      status: "incompatible",
      title: "CPU exceeds the board's supported TDP",
      explanation: `${board.product.name} supports CPUs up to ${limit.value} W TDP; ${cpu.product.name} is rated at ${result.values.tdp} W.`,
      resolution: "Choose a board without this limit, or a lower-TDP CPU.",
      affected,
      evidence,
    });
  },
});
