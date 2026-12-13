import { z } from "zod";
import { MemoryFormFactor, MemoryProfile, MemoryType } from "../values";
import { defineAttributes } from "./define";
import { Millimetres, PositiveInt, PositiveNumber, ShortText } from "./common";

export const MEMORY_ATTRIBUTES = defineAttributes("memory", "memory", {
  type: { label: "Type", schema: MemoryType, filter: "enum", critical: true },
  form_factor: { label: "Module type", schema: MemoryFormFactor, filter: "enum", critical: true },
  module_count: { label: "Modules", schema: PositiveInt, filter: "enum", critical: true },
  module_capacity_gb: {
    label: "Capacity per module",
    schema: PositiveInt,
    unit: "GB",
    filter: "enum",
    critical: true,
    better: "higher",
  },
  speed_mts: {
    label: "Speed",
    schema: PositiveInt,
    unit: "MT/s",
    filter: "range",
    critical: true,
    better: "higher",
  },
  cas_latency: {
    label: "CAS latency",
    schema: PositiveInt,
    filter: "range",
    critical: false,
    better: "lower",
  },
  timings: { label: "Timings", schema: ShortText, filter: "none", critical: false },
  voltage_v: {
    label: "Voltage",
    schema: PositiveNumber,
    unit: "V",
    filter: "range",
    critical: false,
  },
  ecc: { label: "ECC", schema: z.boolean(), filter: "boolean", critical: true },
  registered: {
    label: "Registered (RDIMM)",
    schema: z.boolean(),
    filter: "boolean",
    critical: true,
  },
  profile: { label: "Overclocking profile", schema: MemoryProfile, filter: "enum", critical: true },
  height_mm: {
    label: "Module height",
    schema: Millimetres,
    unit: "mm",
    filter: "range",
    critical: false,
  },
  rgb: { label: "RGB lighting", schema: z.boolean(), filter: "boolean", critical: false },
});
