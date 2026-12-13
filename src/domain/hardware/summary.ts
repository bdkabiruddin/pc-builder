import type { AttributeKey } from "./attributes";
import type { CategoryCode } from "./categories";

/** The handful of attributes shown in catalog lists and the builder for each category. */
export const SUMMARY_ATTRIBUTES: Readonly<Record<CategoryCode, readonly AttributeKey[]>> = {
  cpu: [
    "cpu.socket",
    "cpu.cores",
    "cpu.threads",
    "cpu.boost_clock_ghz",
    "cpu.tdp_w",
    "cpu.integrated_graphics",
  ],
  cpu_cooler: ["cooler.type", "cooler.height_mm", "cooler.radiator_mm", "cooler.fan_count"],
  motherboard: [
    "motherboard.socket",
    "motherboard.chipset",
    "motherboard.form_factor",
    "motherboard.memory_type",
    "motherboard.memory_slots",
  ],
  memory: [
    "memory.type",
    "memory.module_count",
    "memory.module_capacity_gb",
    "memory.speed_mts",
    "memory.cas_latency",
  ],
  gpu: ["gpu.chip", "gpu.vram_gb", "gpu.board_power_w", "gpu.length_mm", "gpu.slot_width"],
  storage: [
    "storage.type",
    "storage.capacity_gb",
    "storage.form_factor",
    "storage.pcie_gen",
    "storage.read_mbps",
  ],
  case: [
    "case.size_class",
    "case.motherboard_form_factors",
    "case.gpu_max_length_mm",
    "case.cpu_cooler_max_height_mm",
  ],
  psu: ["psu.wattage_w", "psu.efficiency", "psu.form_factor", "psu.atx_version", "psu.modular"],
  case_fan: ["fan.size_mm", "fan.pack_count", "fan.airflow_cfm", "fan.noise_max_dba"],
  os: ["os.family", "os.edition", "os.isa"],
  monitor: [
    "monitor.size_in",
    "monitor.width_px",
    "monitor.height_px",
    "monitor.refresh_hz",
    "monitor.panel_type",
  ],
  keyboard: ["keyboard.connection", "keyboard.layout", "keyboard.switch_type"],
  mouse: ["mouse.connection", "mouse.max_dpi", "mouse.weight_g"],
  audio: ["audio.type", "audio.connection", "audio.microphone"],
  accessory: ["accessory.kind"],
};
