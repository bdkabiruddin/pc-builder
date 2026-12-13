import { CASE_MOUNT_POSITIONS, mountEquivalents } from "../../hardware/values";
import { REFERENCES } from "../references";
import { componentRef, defineRule } from "../rule";
import type { Finding } from "../types";

export const coolerSocketRule = defineRule({
  id: "cooler.socket",
  version: 2,
  group: "cooling",
  title: "Cooler supports the CPU socket",
  description: "The cooler must ship with (or offer) a mounting kit for the CPU socket.",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const cooler = ctx.one("cpu_cooler");
    const cpu = ctx.one("cpu");
    if (!cooler || !cpu) return null;
    const result = ctx.read({ sockets: [cooler, "cooler.sockets"], socket: [cpu, "cpu.socket"] });
    if (!result.known)
      return ctx.unknown("Cooler socket support unverified", [cooler, cpu], result);
    const affected = [componentRef(cooler), componentRef(cpu)];
    if (result.values.sockets.includes(result.values.socket)) {
      return ctx.outcome({
        status: "compatible",
        title: `Cooler supports ${result.values.socket}`,
        explanation: `${cooler.product.name} lists ${result.values.socket} among its supported sockets.`,
        affected,
        evidence: result.evidence,
      });
    }
    const equivalent = mountEquivalents(result.values.socket).find((socket) =>
      result.values.sockets.includes(socket),
    );
    if (equivalent) {
      return ctx.outcome({
        status: "attention",
        title: `${result.values.socket} not listed; ${equivalent} mounting is`,
        explanation: `${cooler.product.name} lists ${result.values.sockets.join(", ")}. ${result.values.socket} uses the same cooler mounting as ${equivalent} according to the platform vendor, so the cooler most likely fits, but its manufacturer's socket list in our data does not include ${result.values.socket}.`,
        resolution: `Confirm ${result.values.socket} support on the cooler manufacturer's compatibility page; some coolers need an updated mounting kit.`,
        affected,
        evidence: result.evidence,
      });
    }
    return ctx.outcome({
      status: "incompatible",
      title: `Cooler does not support ${result.values.socket}`,
      explanation: `${cooler.product.name} supports ${result.values.sockets.join(", ")}, not ${result.values.socket}.`,
      resolution:
        "Choose a cooler that lists this socket, or check whether the manufacturer offers a separate mounting kit.",
      affected,
      evidence: result.evidence,
    });
  },
});

export const coolerHeightRule = defineRule({
  id: "cooler.case-height",
  version: 1,
  group: "cooling",
  title: "Air cooler fits the case (height)",
  description: "An air cooler's height must not exceed the case's CPU cooler clearance.",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: { tightMarginMm: 3 },
  evaluate(ctx) {
    const cooler = ctx.one("cpu_cooler");
    const pc = ctx.one("case");
    if (!cooler || !pc) return null;
    const type = ctx.read({ type: [cooler, "cooler.type"] });
    if (!type.known) return ctx.unknown("Cooler clearance unverified", [cooler], type);
    if (type.values.type !== "air") return null;
    const result = ctx.read({
      height: [cooler, "cooler.height_mm"],
      max: [pc, "case.cpu_cooler_max_height_mm"],
    });
    if (!result.known)
      return ctx.unknown("Cooler height clearance unverified", [cooler, pc], result);
    const { height, max } = result.values;
    const margin = Number((max - height).toFixed(1));
    const affected = [componentRef(cooler), componentRef(pc)];
    if (margin < 0) {
      return ctx.outcome({
        status: "incompatible",
        title: "CPU cooler is too tall for the case",
        explanation: `${cooler.product.name} is ${height} mm tall; ${pc.product.name} allows up to ${max} mm.`,
        resolution: "Choose a lower-profile cooler, a liquid cooler, or a wider case.",
        affected,
        evidence: result.evidence,
      });
    }
    if (margin < ctx.params.tightMarginMm) {
      return ctx.outcome({
        status: "attention",
        title: `Tight cooler fit (${margin} mm spare)`,
        explanation: `${cooler.product.name} fits with only ${margin} mm to spare; side-panel fans or manufacturing tolerance can make it collide.`,
        resolution:
          "Confirm clearance with the case manual and leave side-panel fan positions empty.",
        affected,
        evidence: result.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: `Cooler height fits (${margin} mm spare)`,
      explanation: `${cooler.product.name} is ${height} mm tall; the case allows ${max} mm.`,
      affected,
      evidence: result.evidence,
    });
  },
});

export const radiatorFitRule = defineRule({
  id: "cooler.radiator-fit",
  version: 1,
  group: "cooling",
  title: "Liquid cooler radiator has a mounting position",
  description: "The case must support the radiator size in at least one mounting position.",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const cooler = ctx.one("cpu_cooler");
    const pc = ctx.one("case");
    if (!cooler || !pc) return null;
    const type = ctx.read({ type: [cooler, "cooler.type"] });
    if (!type.known || type.values.type !== "liquid") return null;
    const result = ctx.read({
      size: [cooler, "cooler.radiator_mm"],
      support: [pc, "case.radiator_support"],
    });
    if (!result.known) return ctx.unknown("Radiator fit unverified", [cooler, pc], result);
    const { size, support } = result.values;
    const positions = CASE_MOUNT_POSITIONS.filter((position) => support[position]?.includes(size));
    const affected = [componentRef(cooler), componentRef(pc)];
    if (positions.length === 0) {
      return ctx.outcome({
        status: "incompatible",
        title: `No ${size} mm radiator position`,
        explanation: `${pc.product.name} has no mounting position for a ${size} mm radiator.`,
        resolution:
          "Choose a cooler with a supported radiator size, an air cooler, or a different case.",
        affected,
        evidence: result.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: `${size} mm radiator fits (${positions.join(", ")})`,
      explanation: `${pc.product.name} supports a ${size} mm radiator in the ${positions.join(" or ")} position. Radiator thickness and clearance to memory/VRM heatsinks are not checked.`,
      affected,
      evidence: result.evidence,
    });
  },
});

export const coolerRamClearanceRule = defineRule({
  id: "cooler.ram-clearance",
  version: 1,
  group: "cooling",
  title: "Air cooler clears memory modules",
  description:
    "Tall memory heat spreaders can collide with an air cooler's heatsink or fan overhang.",
  severity: "minor",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const cooler = ctx.one("cpu_cooler");
    const kits = ctx.all("memory");
    if (!cooler || kits.length === 0) return null;
    const type = ctx.read({ type: [cooler, "cooler.type"] });
    if (!type.known || type.values.type !== "air") return null;
    return kits.map((kit): Finding => {
      const result = ctx.read({
        clearance: [cooler, "cooler.ram_clearance_mm"],
        height: [kit, "memory.height_mm"],
      });
      if (!result.known)
        return ctx.unknown("Memory clearance under cooler unverified", [cooler, kit], result);
      const affected = [componentRef(cooler), componentRef(kit)];
      if (result.values.height > result.values.clearance) {
        return ctx.outcome({
          status: "attention",
          title: "Memory taller than cooler clearance",
          explanation: `${kit.product.name} modules are ${result.values.height} mm tall; ${cooler.product.name} clears ${result.values.clearance} mm. The front fan may need to be raised (increasing total height) or the kit may not fit.`,
          resolution: "Choose low-profile memory or re-check cooler height with the fan raised.",
          affected,
          evidence: result.evidence,
        });
      }
      return ctx.outcome({
        status: "compatible",
        title: "Memory clears the cooler",
        explanation: `${result.values.height} mm modules fit under ${result.values.clearance} mm of clearance.`,
        affected,
        evidence: result.evidence,
      });
    });
  },
});

export const coolerCapacityRule = defineRule({
  id: "cooler.thermal-capacity",
  version: 1,
  group: "cooling",
  title: "Cooler thermal rating vs. CPU power",
  description:
    "Compares the vendor's thermal rating with the CPU's maximum package power. Vendor ratings are not standardized, so this is advisory.",
  severity: "minor",
  references: [REFERENCES.manufacturerSpecs, REFERENCES.amdPowerDefinitions],
  defaults: {},
  evaluate(ctx) {
    const cooler = ctx.one("cpu_cooler");
    const cpu = ctx.one("cpu");
    if (!cooler || !cpu) return null;
    const rating = ctx.optional(cooler, "cooler.rated_tdp_w");
    if (!rating) return null;
    const cpuLine = ctx.power.lines.find((line) => line.category === "cpu");
    if (!cpuLine || cpuLine.totalWatts === null) return null;
    const affected = [componentRef(cooler), componentRef(cpu)];
    if (rating.value < cpuLine.totalWatts) {
      return ctx.outcome({
        status: "limited",
        title: "Cooler rated below the CPU's maximum power",
        explanation: `${cooler.product.name} is rated for ${rating.value} W by its manufacturer; ${cpu.product.name} can draw up to about ${cpuLine.totalWatts} W at stock settings. Expect higher temperatures and possible clock reduction under sustained all-core load.`,
        resolution:
          "Fine for gaming and light loads; choose a stronger cooler for sustained heavy workloads.",
        affected,
        evidence: [rating.evidence],
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: "Cooler rating covers CPU power",
      explanation: `Vendor rating ${rating.value} W ≥ CPU maximum ≈${cpuLine.totalWatts} W.`,
      affected,
      evidence: [rating.evidence],
    });
  },
});
