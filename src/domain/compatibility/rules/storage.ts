import { REFERENCES } from "../references";
import { componentRef, defineRule } from "../rule";
import type { Finding, MissingSpec } from "../types";

export const m2AllocationRule = defineRule({
  id: "storage.m2-allocation",
  version: 1,
  group: "storage",
  title: "M.2 drives have compatible slots",
  description:
    "Finds a slot for every M.2 drive that matches its length and interface (NVMe/SATA), taking lane sharing (disabled ports and slots) into account.",
  severity: "critical",
  references: [REFERENCES.m2, REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const board = ctx.one("motherboard");
    if (!board) return null;
    const drives = ctx
      .all("storage")
      .filter((drive) => ctx.optional(drive, "storage.form_factor")?.value === "m2");
    if (drives.length === 0) return null;
    const slots = ctx.read({ slots: [board, "motherboard.m2_slots"] });
    if (!slots.known)
      return ctx.unknown("M.2 slot availability unverified", [board, ...drives], slots);

    const findings: Finding[] = [];
    const missing: MissingSpec[] = [];
    for (const drive of drives) {
      const details = ctx.read({
        size: [drive, "storage.m2_size"],
        iface: [drive, "storage.interface"],
      });
      if (!details.known) missing.push(...details.missing);
    }
    if (missing.length > 0) {
      findings.push(
        ctx.unknown("M.2 drive details incomplete", drives, { missing, evidence: slots.evidence }),
      );
    }

    const plan = ctx.expansion;
    const affected = [componentRef(board), ...drives.map(componentRef)];
    const unplaced = plan.m2Placements.filter((placement) => placement.slot === null);
    if (plan.conflicts.length > 0 || unplaced.length > 0) {
      const reasons = [
        ...unplaced.map(
          (placement) =>
            `No compatible free M.2 slot for ${placement.drive.name}${placement.drive.size ? ` (M.2 ${placement.drive.size}${placement.drive.mode ? `, ${placement.drive.mode === "pcie" ? "NVMe" : "SATA"}` : ""})` : ""}.`,
        ),
        ...plan.conflicts,
      ];
      findings.push(
        ctx.outcome({
          status: "incompatible",
          title: "Not every M.2 drive can be installed",
          explanation: `${reasons.join(" ")} ${board.product.name} has ${slots.values.slots.length} M.2 slot${slots.values.slots.length === 1 ? "" : "s"}: ${slots.values.slots.map((slot) => `${slot.label} (${slot.sizes.join("/")}${slot.pcieGen ? `, PCIe ${slot.pcieGen}.0` : ""}${slot.sata ? ", SATA" : ""})`).join("; ")}.`,
          resolution:
            'Use fewer M.2 drives, a PCIe adapter card, or 2.5" SATA drives for extra capacity.',
          affected,
          evidence: slots.evidence,
        }),
      );
      return findings;
    }

    const placements = plan.m2Placements.map((placement) => {
      const link = placement.linkGen
        ? ` at PCIe ${placement.linkGen}.0 x${placement.linkLanes}`
        : placement.drive.mode === "sata"
          ? " (SATA mode)"
          : "";
      return `${placement.drive.name} → ${placement.slot?.label}${link}`;
    });
    const slowed = plan.m2Placements.filter(
      (placement) =>
        placement.drive.gen !== undefined &&
        placement.linkGen !== undefined &&
        placement.linkGen < placement.drive.gen,
    );
    const disabledSata = plan.disabledResources.filter((resource) => resource.startsWith("sata:"));
    const notes: string[] = [];
    if (disabledSata.length > 0)
      notes.push(
        `This arrangement disables SATA port${disabledSata.length === 1 ? "" : "s"} ${disabledSata.map((r) => r.slice(5)).join(", ")}.`,
      );

    if (plan.undocumentedSharing.length > 0) {
      const hasSataDrives = ctx
        .all("storage")
        .some((drive) =>
          ["2.5in", "3.5in"].includes(ctx.optional(drive, "storage.form_factor")?.value ?? ""),
        );
      findings.push(
        ctx.outcome({
          status: "unknown",
          title: "Lane sharing for used M.2 slots not documented",
          explanation: `Planned: ${placements.join("; ")}. Our data does not document which ports or slots are disabled when ${plan.undocumentedSharing.join(", ")} ${plan.undocumentedSharing.length === 1 ? "is" : "are"} populated.`,
          resolution: "Check the motherboard manual's lane-sharing table before installing drives.",
          affected,
          evidence: slots.evidence,
          severity: hasSataDrives || ctx.all("gpu").length > 1 ? "major" : "minor",
        }),
      );
      return findings;
    }

    if (slowed.length > 0) {
      findings.push(
        ctx.outcome({
          status: "limited",
          title: "Some M.2 drives run below their rated interface",
          explanation:
            `Planned: ${placements.join("; ")}. ${slowed.map((p) => `${p.drive.name} supports PCIe ${p.drive.gen}.0 but its slot runs at ${p.linkGen}.0`).join("; ")}. ${notes.join(" ")}`.trim(),
          resolution:
            "Acceptable for most workloads; sequential transfer speeds will be capped by the slot.",
          affected,
          evidence: slots.evidence,
        }),
      );
      return findings;
    }

    findings.push(
      ctx.outcome({
        status: "compatible",
        title: "All M.2 drives have suitable slots",
        explanation: `Planned: ${placements.join("; ")}. ${notes.join(" ")}`.trim(),
        affected,
        evidence: slots.evidence,
      }),
    );
    return findings;
  },
});

export const sataPortsRule = defineRule({
  id: "storage.sata-ports",
  version: 1,
  group: "storage",
  title: "Enough SATA ports for SATA drives",
  description: "Counts SATA ports left after lane sharing with populated M.2 slots.",
  severity: "major",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const board = ctx.one("motherboard");
    if (!board) return null;
    const drives = ctx.all("storage").filter((drive) => {
      const formFactor = ctx.optional(drive, "storage.form_factor")?.value;
      return (
        (formFactor === "2.5in" || formFactor === "3.5in") &&
        ctx.optional(drive, "storage.interface")?.value === "sata"
      );
    });
    if (drives.length === 0) return null;
    const ports = ctx.read({ ports: [board, "motherboard.sata_ports"] });
    if (!ports.known)
      return ctx.unknown("SATA port availability unverified", [board, ...drives], ports);
    const plan = ctx.expansion;
    const needed = drives.reduce((sum, drive) => sum + drive.quantity, 0);
    const available = plan.sataPortsAvailable ?? ports.values.ports;
    const lost = ports.values.ports - available;
    const affected = [componentRef(board), ...drives.map(componentRef)];
    if (needed > available) {
      return ctx.outcome({
        status: "incompatible",
        title: "Not enough SATA ports",
        explanation: `${needed} SATA drives need ports; ${board.product.name} has ${ports.values.ports}${lost > 0 ? `, of which ${lost} ${lost === 1 ? "is" : "are"} disabled by the M.2 drives' lane sharing` : ""}.`,
        resolution:
          "Reduce SATA drives, rearrange M.2 drives, or add a SATA controller card (and include it in the build).",
        affected,
        evidence: ports.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: `${needed} of ${available} SATA ports used`,
      explanation: `${available} SATA port${available === 1 ? "" : "s"} available${lost > 0 ? ` (${lost} disabled by M.2 lane sharing)` : ""}.`,
      affected,
      evidence: ports.evidence,
    });
  },
});

export const driveBaysRule = defineRule({
  id: "storage.drive-bays",
  version: 1,
  group: "storage",
  title: 'Case has mounting positions for 2.5"/3.5" drives',
  description: '3.5" drives need 3.5" bays; 2.5" drives can use 2.5" mounts or spare 3.5" bays.',
  severity: "major",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const pc = ctx.one("case");
    if (!pc) return null;
    let large = 0;
    let small = 0;
    const drives = ctx.all("storage").filter((drive) => {
      const formFactor = ctx.optional(drive, "storage.form_factor")?.value;
      if (formFactor === "3.5in") large += drive.quantity;
      if (formFactor === "2.5in") small += drive.quantity;
      return formFactor === "3.5in" || formFactor === "2.5in";
    });
    if (drives.length === 0) return null;
    const bays = ctx.read({ large: [pc, "case.drive_bays_35"], small: [pc, "case.drive_bays_25"] });
    if (!bays.known)
      return ctx.unknown("Drive mounting positions unverified", [pc, ...drives], bays);
    const affected = [componentRef(pc), ...drives.map(componentRef)];
    const spareLarge = bays.values.large - large;
    const smallCapacity = bays.values.small + Math.max(0, spareLarge);
    if (spareLarge < 0 || small > smallCapacity) {
      return ctx.outcome({
        status: "attention",
        title: "Not enough drive mounting positions",
        explanation: `The build has ${large} × 3.5" and ${small} × 2.5" drives; ${pc.product.name} offers ${bays.values.large} × 3.5" and ${bays.values.small} × 2.5" positions.`,
        resolution: "Choose a case with more drive bays, or use M.2 drives instead.",
        affected,
        evidence: bays.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: "Drive mounting positions available",
      explanation: `${large} × 3.5" and ${small} × 2.5" drives fit ${bays.values.large} × 3.5" and ${bays.values.small} × 2.5" positions.`,
      affected,
      evidence: bays.evidence,
    });
  },
});
