import type { DisplayPortSpec } from "../../hardware/values";
import { REFERENCES } from "../references";
import { componentRef, defineRule } from "../rule";
import type { Evidence, Finding, MissingSpec } from "../types";

export const osRequirementsRule = defineRule({
  id: "os.requirements",
  version: 1,
  group: "software",
  title: "Hardware meets the operating system's minimum requirements",
  description: "Checks CPU architecture, total memory and total storage against the OS minimums.",
  severity: "major",
  references: [REFERENCES.windows11Requirements],
  defaults: {},
  evaluate(ctx) {
    const os = ctx.one("os");
    if (!os) return null;
    const cpu = ctx.one("cpu");
    const kits = ctx.all("memory");
    const drives = ctx.all("storage");
    const requirements = ctx.read({
      isa: [os, "os.isa"],
      memory: [os, "os.min_memory_gb"],
      storage: [os, "os.min_storage_gb"],
    });
    if (!requirements.known) return ctx.unknown("OS requirements unverified", [os], requirements);
    const evidence: Evidence[] = [...requirements.evidence];
    const missing: MissingSpec[] = [];
    const problems: string[] = [];

    if (cpu) {
      const isa = ctx.read({ isa: [cpu, "cpu.isa"] });
      evidence.push(...isa.evidence);
      if (!isa.known) missing.push(...isa.missing);
      else if (isa.values.isa !== requirements.values.isa) {
        problems.push(
          `${os.product.name} requires an ${requirements.values.isa} CPU; ${cpu.product.name} is ${isa.values.isa}`,
        );
      }
    }

    let memoryGb = 0;
    for (const kit of kits) {
      const size = ctx.read({
        count: [kit, "memory.module_count"],
        gb: [kit, "memory.module_capacity_gb"],
      });
      if (!size.known) missing.push(...size.missing);
      else memoryGb += size.values.count * size.values.gb * kit.quantity;
    }
    if (kits.length > 0 && missing.length === 0 && memoryGb < requirements.values.memory) {
      problems.push(
        `it needs at least ${requirements.values.memory} GB of memory (${memoryGb} GB selected)`,
      );
    }

    let storageGb = 0;
    for (const drive of drives) {
      const size = ctx.read({ gb: [drive, "storage.capacity_gb"] });
      if (!size.known) missing.push(...size.missing);
      else storageGb += size.values.gb * drive.quantity;
    }
    if (drives.length > 0 && storageGb < requirements.values.storage) {
      problems.push(
        `it needs at least ${requirements.values.storage} GB of storage (${storageGb} GB selected)`,
      );
    }

    const involved = [os, ...(cpu ? [cpu] : []), ...kits, ...drives];
    if (problems.length > 0) {
      return ctx.outcome({
        status: "incompatible",
        title: "Below the operating system's minimum requirements",
        explanation: `${os.product.name}: ${problems.join("; ")}.`,
        resolution: "Upgrade the components listed or choose a different operating system.",
        affected: involved.map(componentRef),
        evidence,
      });
    }
    if (missing.length > 0)
      return ctx.unknown("OS requirements unverified", involved, { missing, evidence });
    const tpm = ctx.optional(os, "os.requires_tpm2");
    return ctx.outcome({
      status: "compatible",
      title: "Meets the OS minimum hardware requirements",
      explanation: `Architecture, memory and storage meet ${os.product.name}'s minimums.${tpm?.value ? " TPM 2.0, Secure Boot and the vendor's supported-CPU list are not checked here." : ""}`,
      affected: involved.map(componentRef),
      evidence,
    });
  },
});

function connectorTypes(ports: readonly DisplayPortSpec[]): Set<string> {
  return new Set(
    ports.map((port) => (port.type === "Mini DisplayPort" ? "DisplayPort" : port.type)),
  );
}

export const monitorConnectivityRule = defineRule({
  id: "monitor.connectivity",
  version: 1,
  group: "display",
  title: "Monitors can be connected",
  description:
    "Each monitor needs an input type that matches an available graphics output, and there must be enough outputs for all monitors.",
  severity: "major",
  references: [REFERENCES.displayStandards],
  defaults: {},
  evaluate(ctx) {
    const monitors = ctx.all("monitor");
    if (monitors.length === 0) return null;
    const gpus = ctx.all("gpu");
    const evidence: Evidence[] = [];
    const missing: MissingSpec[] = [];
    const outputs: DisplayPortSpec[] = [];
    let sourceName = "";

    if (gpus.length > 0) {
      for (const gpu of gpus) {
        const result = ctx.read({ outputs: [gpu, "gpu.outputs"] });
        evidence.push(...result.evidence);
        if (!result.known) missing.push(...result.missing);
        else
          for (let unit = 0; unit < gpu.quantity; unit += 1) outputs.push(...result.values.outputs);
      }
      sourceName = gpus.map((gpu) => gpu.product.name).join(", ");
    } else {
      const board = ctx.one("motherboard");
      const cpu = ctx.one("cpu");
      if (!board || !cpu || ctx.optional(cpu, "cpu.integrated_graphics")?.value !== true)
        return null;
      const result = ctx.read({ outputs: [board, "motherboard.display_outputs"] });
      evidence.push(...result.evidence);
      if (!result.known) missing.push(...result.missing);
      else outputs.push(...result.values.outputs);
      sourceName = board.product.name;
    }

    const findings: Finding[] = [];
    const available = connectorTypes(outputs);
    const totalOutputs = outputs.reduce((sum, port) => sum + port.count, 0);
    const monitorCount = monitors.reduce((sum, monitor) => sum + monitor.quantity, 0);
    const sources =
      gpus.length > 0
        ? gpus
        : ctx.build.components.filter((c) => c.product.category === "motherboard");

    for (const monitor of monitors) {
      const inputs = ctx.read({ inputs: [monitor, "monitor.inputs"] });
      const affected = [componentRef(monitor), ...sources.map(componentRef)];
      if (!inputs.known || missing.length > 0) {
        findings.push(
          ctx.unknown("Monitor connectivity unverified", [monitor, ...sources], {
            missing: [...missing, ...(inputs.known ? [] : inputs.missing)],
            evidence: [...evidence, ...inputs.evidence],
          }),
        );
        continue;
      }
      const shared = [...connectorTypes(inputs.values.inputs)].filter((type) =>
        available.has(type),
      );
      if (shared.length === 0) {
        findings.push(
          ctx.outcome({
            status: "attention",
            title: "No matching display connector",
            explanation: `${monitor.product.name} accepts ${[...connectorTypes(inputs.values.inputs)].join(", ")}; ${sourceName} offers ${[...available].join(", ") || "no outputs"}. An active adapter would be required.`,
            resolution: "Choose a monitor and graphics output with a common connector type.",
            affected,
            evidence: [...evidence, ...inputs.evidence],
          }),
        );
        continue;
      }
      findings.push(
        ctx.outcome({
          status: "compatible",
          title: `Connects via ${shared.join(" or ")}`,
          explanation: `${monitor.product.name} can connect to ${sourceName} using ${shared.join(" or ")}. Maximum refresh rate at full resolution depends on the connector version and cable.`,
          affected,
          evidence: [...evidence, ...inputs.evidence],
        }),
      );
    }

    if (missing.length === 0 && monitorCount > totalOutputs) {
      findings.push(
        ctx.outcome({
          status: "attention",
          title: `${monitorCount} monitors but ${totalOutputs} outputs`,
          explanation: `${sourceName} provides ${totalOutputs} display outputs for ${monitorCount} monitors.`,
          resolution: "Use DisplayPort daisy-chaining (MST) where supported, or add outputs.",
          affected: [...monitors.map(componentRef), ...sources.map(componentRef)],
          evidence,
        }),
      );
    }
    return findings;
  },
});
