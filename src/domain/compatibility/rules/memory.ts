import type { BuildComponent } from "../../build/build";
import { REFERENCES } from "../references";
import { componentRef, defineRule, type RuleContext } from "../rule";
import type { Evidence, Finding, MissingSpec } from "../types";

function kitModules(ctx: RuleContext, kits: readonly BuildComponent[]) {
  let modules = 0;
  let capacityGb = 0;
  const evidence: Evidence[] = [];
  const missing: MissingSpec[] = [];
  for (const kit of kits) {
    const result = ctx.read({
      count: [kit, "memory.module_count"],
      size: [kit, "memory.module_capacity_gb"],
    });
    evidence.push(...result.evidence);
    if (!result.known) {
      missing.push(...result.missing);
      continue;
    }
    modules += result.values.count * kit.quantity;
    capacityGb += result.values.count * result.values.size * kit.quantity;
  }
  return { modules, capacityGb, evidence, missing, known: missing.length === 0 };
}

export const memoryTypeRule = defineRule({
  id: "memory.type",
  version: 1,
  group: "memory",
  title: "Memory generation supported by motherboard and CPU",
  description:
    "DDR generations are keyed differently and electrically incompatible; the CPU's memory controller must also support the generation.",
  severity: "critical",
  references: [REFERENCES.jedecMemory, REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const kits = ctx.all("memory");
    const board = ctx.one("motherboard");
    const cpu = ctx.one("cpu");
    if (kits.length === 0 || (!board && !cpu)) return null;
    return kits.map((kit): Finding => {
      const kitType = ctx.read({ type: [kit, "memory.type"] });
      if (!kitType.known) return ctx.unknown("Memory generation unverified", [kit], kitType);
      const type = kitType.values.type;
      const evidence = [...kitType.evidence];
      const missing: MissingSpec[] = [];
      const problems: string[] = [];
      const affected = [componentRef(kit)];

      if (board) {
        const boardType = ctx.read({ type: [board, "motherboard.memory_type"] });
        evidence.push(...boardType.evidence);
        affected.push(componentRef(board));
        if (!boardType.known) missing.push(...boardType.missing);
        else if (boardType.values.type !== type)
          problems.push(`${board.product.name} only accepts ${boardType.values.type}`);
      }
      if (cpu) {
        const cpuTypes = ctx.read({ types: [cpu, "cpu.memory_types"] });
        evidence.push(...cpuTypes.evidence);
        affected.push(componentRef(cpu));
        if (!cpuTypes.known) missing.push(...cpuTypes.missing);
        else if (!cpuTypes.values.types.includes(type)) {
          problems.push(
            `${cpu.product.name}'s memory controller supports ${cpuTypes.values.types.join("/")}`,
          );
        }
      }

      if (problems.length > 0) {
        return ctx.outcome({
          status: "incompatible",
          title: `${type} memory not supported`,
          explanation: `${kit.product.name} is ${type}, but ${problems.join(", and ")}.`,
          resolution:
            "Choose a memory kit of the generation supported by both the motherboard and the CPU.",
          affected,
          evidence,
        });
      }
      if (missing.length > 0) {
        return ctx.unknown(
          "Memory generation support unverified",
          [kit, ...(board ? [board] : []), ...(cpu ? [cpu] : [])],
          { missing, evidence },
        );
      }
      return ctx.outcome({
        status: "compatible",
        title: `${type} supported`,
        explanation: `${kit.product.name} (${type}) matches the supported memory generation.`,
        affected,
        evidence,
      });
    });
  },
});

export const memoryFormFactorRule = defineRule({
  id: "memory.form-factor",
  version: 1,
  group: "memory",
  title: "Memory module form factor matches the board",
  description: "Desktop DIMM, laptop SO-DIMM and CAMM2 modules are not interchangeable.",
  severity: "critical",
  references: [REFERENCES.jedecMemory],
  defaults: {},
  evaluate(ctx) {
    const board = ctx.one("motherboard");
    const kits = ctx.all("memory");
    if (!board || kits.length === 0) return null;
    return kits.map((kit) => {
      const result = ctx.read({
        kit: [kit, "memory.form_factor"],
        board: [board, "motherboard.memory_form_factor"],
      });
      if (!result.known)
        return ctx.unknown("Memory module form factor unverified", [kit, board], result);
      const affected = [componentRef(kit), componentRef(board)];
      if (result.values.kit === result.values.board) {
        return ctx.outcome({
          status: "compatible",
          title: `${result.values.kit} modules fit`,
          explanation: `${kit.product.name} uses ${result.values.kit} modules, matching the board's slots.`,
          affected,
          evidence: result.evidence,
        });
      }
      return ctx.outcome({
        status: "incompatible",
        title: "Memory module form factor mismatch",
        explanation: `${kit.product.name} uses ${result.values.kit} modules, but ${board.product.name} has ${result.values.board} slots.`,
        resolution: `Choose a ${result.values.board} memory kit.`,
        affected,
        evidence: result.evidence,
      });
    });
  },
});

export const memorySlotsRule = defineRule({
  id: "memory.slots",
  version: 1,
  group: "memory",
  title: "Enough memory slots",
  description:
    "The total number of modules across all kits must not exceed the board's memory slots.",
  severity: "critical",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const board = ctx.one("motherboard");
    const kits = ctx.all("memory");
    if (!board || kits.length === 0) return null;
    const totals = kitModules(ctx, kits);
    const slots = ctx.read({ slots: [board, "motherboard.memory_slots"] });
    const evidence = [...totals.evidence, ...slots.evidence];
    const affected = [...kits.map(componentRef), componentRef(board)];
    if (!totals.known || !slots.known) {
      return ctx.unknown("Memory slot usage unverified", [...kits, board], {
        missing: [...totals.missing, ...(slots.known ? [] : slots.missing)],
        evidence,
      });
    }
    if (totals.modules <= slots.values.slots) {
      return ctx.outcome({
        status: "compatible",
        title: `${totals.modules} of ${slots.values.slots} memory slots used`,
        explanation: `The selected memory uses ${totals.modules} module${totals.modules === 1 ? "" : "s"}; ${board.product.name} has ${slots.values.slots} slots.`,
        affected,
        evidence,
      });
    }
    return ctx.outcome({
      status: "incompatible",
      title: "Not enough memory slots",
      explanation: `The selected memory has ${totals.modules} modules, but ${board.product.name} has only ${slots.values.slots} slots.`,
      resolution: "Use fewer, higher-capacity modules, or a board with more memory slots.",
      affected,
      evidence,
    });
  },
});

export const memoryCapacityRule = defineRule({
  id: "memory.capacity",
  version: 1,
  group: "memory",
  title: "Total memory within board and CPU limits",
  description:
    "Total installed memory must not exceed the maximum supported by the motherboard or the CPU memory controller.",
  severity: "major",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const kits = ctx.all("memory");
    const board = ctx.one("motherboard");
    const cpu = ctx.one("cpu");
    if (kits.length === 0 || (!board && !cpu)) return null;
    const totals = kitModules(ctx, kits);
    const evidence = [...totals.evidence];
    const missing = [...totals.missing];
    const limits: { name: string; gb: number }[] = [];
    if (board) {
      const limit = ctx.read({ gb: [board, "motherboard.memory_max_gb"] });
      evidence.push(...limit.evidence);
      if (limit.known) limits.push({ name: board.product.name, gb: limit.values.gb });
      else missing.push(...limit.missing);
    }
    if (cpu) {
      const limit = ctx.read({ gb: [cpu, "cpu.memory_max_gb"] });
      evidence.push(...limit.evidence);
      if (limit.known) limits.push({ name: cpu.product.name, gb: limit.values.gb });
      else missing.push(...limit.missing);
    }
    const involved = [...kits, ...(board ? [board] : []), ...(cpu ? [cpu] : [])];
    const affected = involved.map(componentRef);
    const exceeded = totals.known ? limits.filter((limit) => totals.capacityGb > limit.gb) : [];
    if (exceeded.length > 0) {
      return ctx.outcome({
        status: "incompatible",
        title: "Total memory exceeds supported maximum",
        explanation: `${totals.capacityGb} GB is installed, but ${exceeded.map((limit) => `${limit.name} supports up to ${limit.gb} GB`).join(" and ")}.`,
        resolution: "Reduce total memory capacity or choose a platform that supports more.",
        affected,
        evidence,
      });
    }
    if (missing.length > 0)
      return ctx.unknown("Memory capacity limits unverified", involved, { missing, evidence });
    return ctx.outcome({
      status: "compatible",
      title: `${totals.capacityGb} GB within limits`,
      explanation: `${totals.capacityGb} GB total is within the supported maximum (${limits.map((limit) => `${limit.gb} GB`).join(" / ")}).`,
      affected,
      evidence,
    });
  },
});

export const memorySpeedRule = defineRule({
  id: "memory.speed",
  version: 1,
  group: "memory",
  title: "Memory speed vs. platform support",
  description:
    "Kits rated above the CPU's official memory speed rely on XMP/EXPO overclocking profiles; above the board's listed maximum they will likely run slower than rated.",
  severity: "minor",
  references: [REFERENCES.jedecMemory, REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const kits = ctx.all("memory");
    const board = ctx.one("motherboard");
    const cpu = ctx.one("cpu");
    if (kits.length === 0 || (!board && !cpu)) return null;
    const totals = kitModules(ctx, kits);
    return kits.map((kit): Finding => {
      const kitSpeed = ctx.read({ speed: [kit, "memory.speed_mts"] });
      if (!kitSpeed.known) return ctx.unknown("Memory speed support unverified", [kit], kitSpeed);
      const speed = kitSpeed.values.speed;
      const evidence = [...kitSpeed.evidence];
      const missing: MissingSpec[] = [];
      const affected = [componentRef(kit)];

      let cpuRated: number | undefined;
      if (cpu) {
        affected.push(componentRef(cpu));
        // memory_max_speed_mts describes the newest supported generation; CPUs that also accept
        // DDR4 publish a separate DDR4 rating.
        const kitType = ctx.optional(kit, "memory.type")?.value;
        const cpuTypes = ctx.optional(cpu, "cpu.memory_types")?.value ?? [];
        const usesDdr4Rating = kitType === "DDR4" && cpuTypes.includes("DDR5");
        const rated = usesDdr4Rating
          ? ctx.read({
              speed1: [cpu, "cpu.memory_max_speed_ddr4_mts"],
              channels: [cpu, "cpu.memory_channels"],
            })
          : ctx.read({
              speed1: [cpu, "cpu.memory_max_speed_mts"],
              channels: [cpu, "cpu.memory_channels"],
            });
        evidence.push(...rated.evidence);
        if (rated.known) {
          cpuRated = rated.values.speed1;
          const twoPerChannel = totals.known && totals.modules > rated.values.channels;
          const rated2 =
            twoPerChannel && !usesDdr4Rating
              ? ctx.optional(cpu, "cpu.memory_max_speed_2dpc_mts")
              : undefined;
          if (rated2) {
            cpuRated = rated2.value;
            evidence.push(rated2.evidence);
          }
        } else missing.push(...rated.missing);
      }
      let boardMax: number | undefined;
      if (board) {
        affected.push(componentRef(board));
        const max = ctx.optional(board, "motherboard.memory_max_speed_mts");
        if (max) {
          boardMax = max.value;
          evidence.push(max.evidence);
        }
      }

      if (boardMax !== undefined && speed > boardMax) {
        return ctx.outcome({
          status: "attention",
          title: `Kit rated above the board's listed ${boardMax} MT/s`,
          explanation: `${kit.product.name} is rated ${speed} MT/s, but ${board?.product.name} lists up to ${boardMax} MT/s. The kit will most likely have to run at a lower speed.`,
          resolution:
            "Choose a kit at or below the board's listed speed, or accept running it slower.",
          affected,
          evidence,
        });
      }
      if (cpuRated !== undefined && speed > cpuRated) {
        return ctx.outcome({
          status: "limited",
          title: `Rated speed needs XMP/EXPO (official: ${cpuRated} MT/s)`,
          explanation: `The CPU officially supports ${cpuRated} MT/s in this configuration. ${kit.product.name} runs at its rated ${speed} MT/s only with its overclocking profile enabled, which is not guaranteed to be stable.`,
          resolution:
            "Enable the XMP/EXPO profile in the BIOS and test stability; it falls back to a JEDEC speed otherwise.",
          affected,
          evidence,
        });
      }
      if (missing.length > 0)
        return ctx.unknown("Memory speed support unverified", [kit, ...(cpu ? [cpu] : [])], {
          missing,
          evidence,
        });
      return ctx.outcome({
        status: "compatible",
        title: `${speed} MT/s within official support`,
        explanation: `${kit.product.name} runs at ${speed} MT/s, within the platform's official memory speed.`,
        affected,
        evidence,
      });
    });
  },
});

export const memoryEccRule = defineRule({
  id: "memory.ecc-registered",
  version: 1,
  group: "memory",
  title: "ECC and registered memory support",
  description:
    "Registered (RDIMM) modules need a board that supports them; ECC only functions when both board and CPU support it.",
  severity: "major",
  references: [REFERENCES.jedecMemory, REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const board = ctx.one("motherboard");
    const cpu = ctx.one("cpu");
    const kits = ctx.all("memory");
    if (!board || kits.length === 0) return null;
    const findings: Finding[] = [];
    for (const kit of kits) {
      const kitInfo = ctx.read({
        ecc: [kit, "memory.ecc"],
        registered: [kit, "memory.registered"],
      });
      if (!kitInfo.known) {
        findings.push(ctx.unknown("ECC/registered support unverified", [kit], kitInfo));
        continue;
      }
      const { ecc, registered } = kitInfo.values;
      if (!ecc && !registered) continue;
      const affected = [componentRef(kit), componentRef(board)];

      if (registered) {
        const boardRdimm = ctx.read({ rdimm: [board, "motherboard.memory_registered"] });
        const evidence = [...kitInfo.evidence, ...boardRdimm.evidence];
        if (!boardRdimm.known) {
          findings.push(
            ctx.unknown("Registered memory support unverified", [kit, board], {
              missing: boardRdimm.missing,
              evidence,
            }),
          );
          continue;
        }
        if (!boardRdimm.values.rdimm) {
          findings.push(
            ctx.outcome({
              status: "incompatible",
              title: "Registered (RDIMM) memory not supported",
              explanation: `${kit.product.name} is registered memory; ${board.product.name} only supports unbuffered modules.`,
              resolution:
                "Choose unbuffered (UDIMM) memory, or a workstation/server board that supports RDIMMs.",
              affected,
              evidence,
            }),
          );
          continue;
        }
        findings.push(
          ctx.outcome({
            status: "compatible",
            title: "Registered memory supported",
            explanation: `${board.product.name} supports registered (RDIMM) modules.`,
            affected,
            evidence,
          }),
        );
        continue;
      }

      // Unbuffered ECC: works on most consumer boards, but error correction is only active when
      // both the board and the CPU support it.
      const boardEcc = ctx.read({ ecc: [board, "motherboard.memory_ecc"] });
      const cpuEcc = cpu ? ctx.read({ ecc: [cpu, "cpu.ecc_support"] }) : undefined;
      const evidence = [...kitInfo.evidence, ...boardEcc.evidence, ...(cpuEcc?.evidence ?? [])];
      const missing = [
        ...(boardEcc.known ? [] : boardEcc.missing),
        ...(cpuEcc && !cpuEcc.known ? cpuEcc.missing : []),
      ];
      const unsupported =
        (boardEcc.known && !boardEcc.values.ecc) || (cpuEcc?.known === true && !cpuEcc.values.ecc);
      if (unsupported) {
        findings.push(
          ctx.outcome({
            status: "limited",
            title: "ECC modules will run without error correction",
            explanation: `${kit.product.name} is ECC memory, but ${!boardEcc.known || boardEcc.values.ecc ? cpu?.product.name : board.product.name} does not support ECC, so modules will work as regular memory without error correction.`,
            resolution:
              "Use non-ECC memory to save cost, or a platform with ECC support if you need it.",
            affected: cpu ? [...affected, componentRef(cpu)] : affected,
            evidence,
            severity: "minor",
          }),
        );
      } else if (missing.length > 0) {
        findings.push(
          ctx.unknown(
            "ECC functionality unverified",
            [kit, board, ...(cpu ? [cpu] : [])],
            { missing, evidence },
            undefined,
          ),
        );
      } else {
        findings.push(
          ctx.outcome({
            status: "compatible",
            title: "ECC supported",
            explanation:
              "Board and CPU both support ECC; confirm in the OS that error correction is active.",
            affected: cpu ? [...affected, componentRef(cpu)] : affected,
            evidence,
          }),
        );
      }
    }
    return findings;
  },
});

export const memoryPopulationRule = defineRule({
  id: "memory.population",
  version: 1,
  group: "memory",
  title: "Memory channel population and kit mixing",
  description:
    "Fewer modules than memory channels halves bandwidth; mixing separately purchased kits is not validated by memory vendors.",
  severity: "minor",
  references: [REFERENCES.jedecMemory],
  defaults: {},
  evaluate(ctx) {
    const kits = ctx.all("memory");
    const cpu = ctx.one("cpu");
    if (kits.length === 0) return null;
    const findings: Finding[] = [];
    const totals = kitModules(ctx, kits);
    const kitUnits = kits.reduce((sum, kit) => sum + kit.quantity, 0);
    if (kitUnits > 1) {
      findings.push(
        ctx.outcome({
          status: "attention",
          title: "Multiple memory kits combined",
          explanation:
            "Modules from separately purchased kits are not tested together by the vendor and may not run at their rated speed or timings, even when identical.",
          resolution: "Prefer a single kit containing all modules you need.",
          affected: kits.map(componentRef),
          evidence: totals.evidence,
        }),
      );
    }
    if (cpu && totals.known) {
      const channels = ctx.read({ channels: [cpu, "cpu.memory_channels"] });
      if (!channels.known) {
        findings.push(
          ctx.unknown("Memory channel population unverified", [cpu, ...kits], {
            missing: channels.missing,
            evidence: totals.evidence,
          }),
        );
      } else {
        const evidence = [...totals.evidence, ...channels.evidence];
        const count = channels.values.channels;
        const affected = [...kits.map(componentRef), componentRef(cpu)];
        if (totals.modules < count) {
          findings.push(
            ctx.outcome({
              status: "limited",
              title: `${totals.modules} module${totals.modules === 1 ? "" : "s"} for ${count} memory channels`,
              explanation: `The CPU has ${count} memory channels; with ${totals.modules} module${totals.modules === 1 ? "" : "s"} only part of the available memory bandwidth is used.`,
              resolution: `Use at least ${count} modules (one per channel) for full bandwidth.`,
              affected,
              evidence,
            }),
          );
        } else if (totals.modules % count !== 0) {
          findings.push(
            ctx.outcome({
              status: "limited",
              title: "Uneven memory channel population",
              explanation: `${totals.modules} modules cannot be spread evenly over ${count} channels, which reduces bandwidth for part of the memory.`,
              resolution: `Use a multiple of ${count} modules.`,
              affected,
              evidence,
            }),
          );
        } else if (kitUnits <= 1) {
          findings.push(
            ctx.outcome({
              status: "compatible",
              title: "Memory channels evenly populated",
              explanation: `${totals.modules} modules populate all ${count} channels evenly.`,
              affected,
              evidence,
            }),
          );
        }
      }
    }
    return findings;
  },
});

export const memoryProfileRule = defineRule({
  id: "memory.profile",
  version: 1,
  group: "memory",
  title: "Overclocking profile matches platform",
  description:
    "EXPO-only kits generally cannot load their profile on Intel platforms; timings must then be set manually.",
  severity: "info",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const cpu = ctx.one("cpu");
    const kits = ctx.all("memory");
    if (!cpu || kits.length === 0) return null;
    const findings: Finding[] = [];
    for (const kit of kits) {
      const result = ctx.read({ profile: [kit, "memory.profile"], vendor: [cpu, "cpu.vendor"] });
      if (!result.known) continue;
      if (result.values.profile === "EXPO" && result.values.vendor === "Intel") {
        findings.push(
          ctx.outcome({
            status: "limited",
            title: "EXPO-only kit on an Intel platform",
            explanation: `${kit.product.name} only carries an AMD EXPO profile. Intel boards generally load XMP profiles, so the rated speed would have to be configured manually.`,
            resolution: "Choose an XMP (or dual XMP+EXPO) kit for an Intel build.",
            affected: [componentRef(kit), componentRef(cpu)],
            evidence: result.evidence,
          }),
        );
      }
    }
    return findings;
  },
});
