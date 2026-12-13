import { REFERENCES } from "../references";
import { componentRef, defineRule } from "../rule";
import type { Evidence, Finding, MissingSpec } from "../types";

export const psuCapacityRule = defineRule({
  id: "psu.capacity",
  version: 1,
  group: "power",
  title: "Power supply capacity vs. estimated load",
  description:
    "The PSU must cover the estimated sustained load; below the recommended capacity (load × headroom) there is little margin for transients, ageing and upgrades.",
  severity: "critical",
  references: [REFERENCES.atxPsuDesignGuide, REFERENCES.amdPowerDefinitions],
  defaults: {},
  evaluate(ctx) {
    const psu = ctx.one("psu");
    if (!psu) return null;
    const wattage = ctx.read({ watts: [psu, "psu.wattage_w"] });
    if (!wattage.known) return ctx.unknown("PSU capacity unverified", [psu], wattage);
    const power = ctx.power;
    const affected = [
      componentRef(psu),
      ...ctx.build.components
        .filter((c) => c.product.category === "cpu" || c.product.category === "gpu")
        .map(componentRef),
    ];
    if (power.sustainedW === null || power.recommendedPsuW === null) {
      return ctx.outcome({
        status: "unknown",
        title: "Power draw could not be fully estimated",
        explanation: `The power draw of ${power.unknownLines.map((line) => line.label).join(", ")} is unknown, so PSU capacity cannot be confirmed. Known components draw about ${power.knownW} W.`,
        resolution: "Verify the missing power specifications with the manufacturer.",
        affected,
        evidence: wattage.evidence,
      });
    }
    const capacity = wattage.values.watts;
    const loadPct = Math.round((power.sustainedW / capacity) * 100);
    if (capacity < power.sustainedW) {
      return ctx.outcome({
        status: "incompatible",
        title: "Power supply too small",
        explanation: `Estimated sustained load is ${power.sustainedW} W, above the ${capacity} W capacity of ${psu.product.name}.`,
        resolution: `Choose a power supply of at least ${power.recommendedPsuW} W.`,
        affected,
        evidence: wattage.evidence,
      });
    }
    if (capacity < power.recommendedPsuW) {
      return ctx.outcome({
        status: "attention",
        title: `Little PSU headroom (${loadPct}% load)`,
        explanation: `Estimated sustained load is ${power.sustainedW} W (${loadPct}% of ${capacity} W). The recommended capacity with headroom is ${power.recommendedPsuW} W.`,
        resolution: `Consider a ${power.recommendedPsuW} W or larger power supply.`,
        affected,
        evidence: wattage.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: `${capacity} W covers ≈${power.sustainedW} W load (${loadPct}%)`,
      explanation: `Estimated sustained load is ${power.sustainedW} W; recommended capacity is ${power.recommendedPsuW} W.`,
      affected,
      evidence: wattage.evidence,
    });
  },
});

export const psuGpuRecommendationRule = defineRule({
  id: "psu.gpu-recommendation",
  version: 1,
  group: "power",
  title: "PSU meets the graphics card vendor's recommendation",
  description: "GPU vendors publish a minimum PSU size for a typical system with that card.",
  severity: "major",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const psu = ctx.one("psu");
    const gpus = ctx.all("gpu");
    if (!psu || gpus.length === 0) return null;
    const findings: Finding[] = [];
    for (const gpu of gpus) {
      const result = ctx.read({
        psu: [psu, "psu.wattage_w"],
        recommended: [gpu, "gpu.recommended_psu_w"],
      });
      if (!result.known) {
        findings.push(ctx.unknown("GPU vendor PSU recommendation unverified", [gpu, psu], result));
        continue;
      }
      const affected = [componentRef(gpu), componentRef(psu)];
      if (result.values.psu < result.values.recommended) {
        findings.push(
          ctx.outcome({
            status: "attention",
            title: `Below the ${result.values.recommended} W recommended for this card`,
            explanation: `The manufacturer of ${gpu.product.name} recommends at least a ${result.values.recommended} W power supply; ${psu.product.name} is ${result.values.psu} W.`,
            resolution: `Use a ${result.values.recommended} W or larger power supply.`,
            affected,
            evidence: result.evidence,
          }),
        );
      } else {
        findings.push(
          ctx.outcome({
            status: "compatible",
            title: "Meets GPU vendor PSU recommendation",
            explanation: `${result.values.psu} W ≥ ${result.values.recommended} W recommended for ${gpu.product.name}.`,
            affected,
            evidence: result.evidence,
          }),
        );
      }
    }
    return findings;
  },
});

export const psuGpuConnectorsRule = defineRule({
  id: "psu.gpu-connectors",
  version: 1,
  group: "power",
  title: "PSU has the graphics card power connectors",
  description:
    "Counts PCIe 8-pin (6+2) and 12V-2x6 connectors required by all cards against the PSU's inventory. A 12V-2x6 input can be fed by the card's included 8-pin adapter.",
  severity: "critical",
  references: [REFERENCES.atxPsuDesignGuide, REFERENCES.pcieCem],
  defaults: { wattsPerEightPin: 150 },
  evaluate(ctx) {
    const psu = ctx.one("psu");
    const gpus = ctx.all("gpu");
    if (!psu || gpus.length === 0) return null;
    const inventory = ctx.read({
      eightPin: [psu, "psu.pcie_8pin_count"],
      highPower: [psu, "psu.12v_2x6_count"],
    });
    const evidence: Evidence[] = [...inventory.evidence];
    const missing: MissingSpec[] = inventory.known ? [] : [...inventory.missing];
    let needEightPin = 0;
    let needHighPower = 0;
    let maxAdapterPins = 0;
    let adaptersKnown = true;
    for (const gpu of gpus) {
      const needs = ctx.read({
        eight: [gpu, "gpu.pcie_8pin_count"],
        six: [gpu, "gpu.pcie_6pin_count"],
        high: [gpu, "gpu.12v_2x6_count"],
      });
      evidence.push(...needs.evidence);
      if (!needs.known) {
        missing.push(...needs.missing);
        continue;
      }
      // A 6+2-pin PSU connector serves either a 6-pin or an 8-pin input.
      needEightPin += (needs.values.eight + needs.values.six) * gpu.quantity;
      needHighPower += needs.values.high * gpu.quantity;
      if (needs.values.high > 0) {
        const adapter = ctx.optional(gpu, "gpu.power_adapter_included");
        const boardPower = ctx.optional(gpu, "gpu.board_power_w");
        if (adapter) evidence.push(adapter.evidence);
        if (!adapter?.value || !boardPower) {
          adaptersKnown = false;
        } else {
          // Adapters use one 150 W PCIe 8-pin input per 150 W of board power (minimum two).
          const pins = Math.max(2, Math.ceil(boardPower.value / ctx.params.wattsPerEightPin));
          maxAdapterPins = Math.max(maxAdapterPins, pins);
        }
      }
    }
    if (missing.length > 0 || !inventory.known) {
      return ctx.unknown("GPU power connectors unverified", [psu, ...gpus], { missing, evidence });
    }
    const affected = [componentRef(psu), ...gpus.map(componentRef)];
    const { eightPin, highPower } = inventory.values;
    const plural = gpus.length > 1 || gpus.some((gpu) => gpu.quantity > 1);

    const nativeShortfall = Math.max(0, needHighPower - highPower);
    if (nativeShortfall === 0) {
      if (eightPin < needEightPin) {
        return ctx.outcome({
          status: "incompatible",
          title: "Not enough PCIe 8-pin connectors",
          explanation: `The graphics card${plural ? "s need" : " needs"} ${needEightPin} PCIe 6/8-pin connectors; ${psu.product.name} provides ${eightPin}.`,
          resolution: "Choose a power supply with more PCIe connectors. Avoid splitter adapters.",
          affected,
          evidence,
        });
      }
      return ctx.outcome({
        status: "compatible",
        title:
          needHighPower > 0
            ? "Native 12V-2x6 connector available"
            : "GPU power connectors available",
        explanation:
          needHighPower > 0
            ? `${psu.product.name} provides ${highPower} native 12V-2x6/12VHPWR connector${highPower === 1 ? "" : "s"} for ${needHighPower} required.`
            : `${needEightPin} PCIe 6/8-pin connector${needEightPin === 1 ? "" : "s"} required; ${eightPin} available.`,
        resolution:
          needHighPower > 0
            ? "Fully seat the 12V-2x6 connector and avoid sharp cable bends near the plug."
            : undefined,
        affected,
        evidence,
      });
    }

    if (!adaptersKnown) {
      return ctx.outcome({
        status: "attention",
        title: "12V-2x6 connection needs an adapter of unknown availability",
        explanation: `The card${plural ? "s need" : " needs"} ${needHighPower} 12V-2x6 connection${needHighPower === 1 ? "" : "s"}; ${psu.product.name} has ${highPower} native connector${highPower === 1 ? "" : "s"}, and it is unknown whether an 8-pin adapter is included.`,
        resolution:
          "Confirm an adapter is included with the card, or choose an ATX 3.x PSU with a native 12V-2x6 cable.",
        affected,
        evidence,
      });
    }
    const adapterNeed = nativeShortfall * maxAdapterPins;
    if (eightPin >= needEightPin + adapterNeed) {
      return ctx.outcome({
        status: "limited",
        title: "Requires the card's included 8-pin adapter",
        explanation: `${psu.product.name} lacks a native 12V-2x6 connector for ${nativeShortfall} input${nativeShortfall === 1 ? "" : "s"}; the included adapter needs ${adapterNeed} PCIe 8-pin connector${adapterNeed === 1 ? "" : "s"} (${eightPin} available).`,
        resolution:
          "Use a separate PSU cable for each adapter input (no daisy-chained pigtails), or choose an ATX 3.x PSU with a native 12V-2x6 cable.",
        affected,
        evidence,
      });
    }
    return ctx.outcome({
      status: "incompatible",
      title: "Cannot power the graphics card",
      explanation: `The card${plural ? "s need" : " needs"} ${needHighPower} 12V-2x6 connection${needHighPower === 1 ? "" : "s"}; ${psu.product.name} has ${highPower} native connector${highPower === 1 ? "" : "s"} and only ${eightPin} PCIe 8-pin connectors, fewer than the ${needEightPin + adapterNeed} needed with the adapter.`,
      resolution: "Choose an ATX 3.x power supply with a native 12V-2x6 connector.",
      affected,
      evidence,
    });
  },
});

export const psuCpuConnectorsRule = defineRule({
  id: "psu.cpu-connectors",
  version: 1,
  group: "power",
  title: "PSU has the CPU (EPS) power connectors",
  description:
    "Boards need at least one EPS 8-pin connection; additional EPS inputs add headroom for high-power CPUs and overclocking.",
  severity: "critical",
  references: [REFERENCES.atxPsuDesignGuide],
  defaults: {},
  evaluate(ctx) {
    const psu = ctx.one("psu");
    const board = ctx.one("motherboard");
    if (!psu || !board) return null;
    const result = ctx.read({
      available: [psu, "psu.eps_8pin_count"],
      connectors: [board, "motherboard.eps_connectors"],
    });
    if (!result.known) return ctx.unknown("CPU power connectors unverified", [psu, board], result);
    const { available, connectors } = result.values;
    const affected = [componentRef(psu), componentRef(board)];
    if (available === 0) {
      return ctx.outcome({
        status: "incompatible",
        title: "PSU has no EPS CPU power connector",
        explanation: `${board.product.name} needs at least one EPS (4+4-pin) CPU power connection; ${psu.product.name} provides none.`,
        resolution: "Choose a power supply with an EPS 8-pin CPU cable.",
        affected,
        evidence: result.evidence,
      });
    }
    if (available < connectors.length) {
      return ctx.outcome({
        status: "limited",
        title: `${available} of ${connectors.length} CPU power inputs can be connected`,
        explanation: `${board.product.name} has ${connectors.length} CPU power inputs (${connectors.map((pins) => `${pins}-pin`).join(" + ")}); ${psu.product.name} provides ${available}. The primary input is sufficient for most CPUs at stock settings; the extra inputs matter for very high-power CPUs and overclocking.`,
        resolution: "For high-end CPUs or overclocking, choose a PSU with enough EPS cables.",
        affected,
        evidence: result.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: "All CPU power inputs can be connected",
      explanation: `${connectors.length} CPU power input${connectors.length === 1 ? "" : "s"} on the board; ${available} EPS connector${available === 1 ? "" : "s"} on the PSU.`,
      affected,
      evidence: result.evidence,
    });
  },
});

export const psuSataConnectorsRule = defineRule({
  id: "psu.sata-connectors",
  version: 1,
  group: "power",
  title: "Enough SATA power connectors",
  description: 'Each 2.5"/3.5" drive needs a SATA power connector.',
  severity: "minor",
  references: [REFERENCES.atxPsuDesignGuide],
  defaults: {},
  evaluate(ctx) {
    const psu = ctx.one("psu");
    if (!psu) return null;
    const drives = ctx.all("storage").filter((drive) => {
      const formFactor = ctx.optional(drive, "storage.form_factor");
      return formFactor?.value === "2.5in" || formFactor?.value === "3.5in";
    });
    const accessoryDraw = ctx
      .all("accessory")
      .reduce(
        (sum, item) =>
          sum +
          (ctx.optional(item, "accessory.sata_power_connectors_used")?.value ?? 0) * item.quantity,
        0,
      );
    const needed = drives.reduce((sum, drive) => sum + drive.quantity, 0) + accessoryDraw;
    if (needed === 0) return null;
    const result = ctx.read({ available: [psu, "psu.sata_count"] });
    if (!result.known)
      return ctx.unknown("SATA power connectors unverified", [psu, ...drives], result);
    const affected = [componentRef(psu), ...drives.map(componentRef)];
    if (needed > result.values.available) {
      return ctx.outcome({
        status: "attention",
        title: "Not enough SATA power connectors",
        explanation: `${needed} SATA power connections are needed; ${psu.product.name} provides ${result.values.available}.`,
        resolution: "Choose a PSU with more SATA connectors; avoid Molex-to-SATA adapters.",
        affected,
        evidence: result.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: "SATA power connectors available",
      explanation: `${needed} needed, ${result.values.available} available.`,
      affected,
      evidence: result.evidence,
    });
  },
});

export const psuCaseFitRule = defineRule({
  id: "psu.case-fit",
  version: 1,
  group: "power",
  title: "Power supply fits the case",
  description:
    "The PSU form factor must be supported by the case, and its length must fit the PSU bay.",
  severity: "critical",
  references: [REFERENCES.atxPsuDesignGuide, REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const psu = ctx.one("psu");
    const pc = ctx.one("case");
    if (!psu || !pc) return null;
    const findings: Finding[] = [];
    const form = ctx.read({
      psu: [psu, "psu.form_factor"],
      supported: [pc, "case.psu_form_factors"],
    });
    const affected = [componentRef(psu), componentRef(pc)];
    if (!form.known) {
      findings.push(ctx.unknown("PSU form factor fit unverified", [psu, pc], form));
    } else if (!form.values.supported.includes(form.values.psu)) {
      findings.push(
        ctx.outcome({
          status: "incompatible",
          title: `${form.values.psu} power supply not supported by the case`,
          explanation: `${pc.product.name} supports ${form.values.supported.join(", ")} power supplies.`,
          resolution: `Choose a ${form.values.supported[0]} power supply.`,
          affected,
          evidence: form.evidence,
        }),
      );
      return findings;
    }
    const length = ctx.read({
      length: [psu, "psu.length_mm"],
      max: [pc, "case.psu_max_length_mm"],
    });
    if (!length.known) {
      findings.push(ctx.unknown("PSU length clearance unverified", [psu, pc], length));
    } else if (length.values.length > length.values.max) {
      findings.push(
        ctx.outcome({
          status: "incompatible",
          title: "Power supply is too long for the case",
          explanation: `${psu.product.name} is ${length.values.length} mm long; ${pc.product.name} fits PSUs up to ${length.values.max} mm.`,
          resolution: "Choose a shorter power supply.",
          affected,
          evidence: length.evidence,
        }),
      );
    } else if (form.known) {
      findings.push(
        ctx.outcome({
          status: "compatible",
          title: `${form.values.psu} PSU fits (${length.values.length}/${length.values.max} mm)`,
          explanation: `${psu.product.name} fits ${pc.product.name}'s power supply bay.`,
          affected,
          evidence: [...form.evidence, ...length.evidence],
        }),
      );
    }
    return findings;
  },
});
