import { type AttributeKey, getAttribute } from "./attributes";
import type { CpuSupportEntry, DisplayPortSpec, M2Slot, PcieSlot, RadiatorSupport } from "./values";

/**
 * Display formatting for specification values. Pure and locale-independent so the same text can
 * appear in API responses, exports and the UI.
 */

function formatNumber(value: number): string {
  if (Number.isInteger(value)) return value.toString();
  return Number(value.toFixed(2)).toString();
}

function formatDisplayPorts(ports: readonly DisplayPortSpec[]): string {
  return ports
    .map((port) => `${port.count}× ${port.type}${port.version ? ` ${port.version}` : ""}`)
    .join(", ");
}

function formatPcieSlots(slots: readonly PcieSlot[]): string {
  if (slots.length === 0) return "None";
  return slots
    .map(
      (slot) =>
        `${slot.label}: ${slot.physical} (x${slot.lanes} Gen${slot.gen}${slot.source ? `, ${slot.source}` : ""})`,
    )
    .join("; ");
}

function formatM2Slots(slots: readonly M2Slot[]): string {
  if (slots.length === 0) return "None";
  return slots
    .map((slot) => {
      const modes = [
        slot.pcieGen ? `PCIe ${slot.pcieGen}.0 x${slot.pcieLanes ?? "?"}` : null,
        slot.sata ? "SATA" : null,
      ].filter(Boolean);
      return `${slot.label}: ${slot.sizes.join("/")} (${modes.join(" + ")})`;
    })
    .join("; ");
}

function formatRadiatorSupport(support: RadiatorSupport): string {
  const parts = Object.entries(support)
    .filter(([, sizes]) => sizes && sizes.length > 0)
    .map(([position, sizes]) => `${position}: ${(sizes ?? []).join("/")} mm`);
  return parts.length > 0 ? parts.join("; ") : "None";
}

function formatCpuSupport(entries: readonly CpuSupportEntry[]): string {
  return entries
    .map((entry) => (entry.minBios ? `${entry.family} (BIOS ${entry.minBios}+)` : entry.family))
    .join(", ");
}

export function formatSpecValue(key: AttributeKey, value: unknown): string {
  const attribute = getAttribute(key);
  const unit = attribute.unit;

  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    const text = formatNumber(value);
    return unit ? `${text} ${unit}` : text;
  }
  if (typeof value === "string") return value;

  switch (key) {
    case "gpu.outputs":
    case "monitor.inputs":
    case "motherboard.display_outputs":
      return Array.isArray(value) && value.length === 0
        ? "None"
        : formatDisplayPorts(value as DisplayPortSpec[]);
    case "motherboard.pcie_slots":
      return formatPcieSlots(value as PcieSlot[]);
    case "motherboard.m2_slots":
      return formatM2Slots(value as M2Slot[]);
    case "case.radiator_support":
      return formatRadiatorSupport(value as RadiatorSupport);
    case "motherboard.cpu_support":
      return formatCpuSupport(value as CpuSupportEntry[]);
    case "motherboard.eps_connectors":
      return (value as string[]).map((pins) => `${pins}-pin`).join(" + ");
    default:
      break;
  }

  if (Array.isArray(value)) return value.map((item) => String(item)).join(", ");
  return JSON.stringify(value);
}
