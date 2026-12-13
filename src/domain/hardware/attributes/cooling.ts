import { z } from "zod";
import { RadiatorSize, Socket } from "../values";
import { defineAttributes } from "./define";
import {
  Millimetres,
  NonNegativeInt,
  PositiveInt,
  PositiveNumber,
  ShortText,
  Watts,
} from "./common";

export const COOLER_ATTRIBUTES = defineAttributes("cooler", "cpu_cooler", {
  type: { label: "Type", schema: z.enum(["air", "liquid"]), filter: "enum", critical: true },
  sockets: {
    label: "Supported sockets",
    schema: z.array(Socket).min(1),
    filter: "multi",
    critical: true,
  },
  height_mm: {
    label: "Height",
    schema: Millimetres,
    unit: "mm",
    filter: "range",
    critical: true,
    description: "Air coolers: total height from the CPU surface including fans.",
  },
  radiator_mm: {
    label: "Radiator size",
    schema: RadiatorSize,
    unit: "mm",
    filter: "enum",
    critical: true,
  },
  radiator_thickness_mm: {
    label: "Radiator thickness",
    schema: Millimetres,
    unit: "mm",
    filter: "range",
    critical: false,
  },
  fan_count: { label: "Fans included", schema: NonNegativeInt, filter: "enum", critical: true },
  fan_size_mm: {
    label: "Fan size",
    schema: PositiveInt,
    unit: "mm",
    filter: "enum",
    critical: false,
  },
  ram_clearance_mm: {
    label: "RAM clearance",
    schema: Millimetres,
    unit: "mm",
    filter: "range",
    critical: false,
    better: "higher",
    description: "Maximum memory module height that fits under the cooler's heatsink/fan overhang.",
  },
  rated_tdp_w: {
    label: "Vendor thermal rating",
    schema: Watts,
    unit: "W",
    filter: "range",
    critical: false,
    better: "higher",
    description: "Manufacturer's claimed cooling capacity. Not standardized across vendors.",
  },
  noise_max_dba: {
    label: "Max noise",
    schema: PositiveNumber,
    unit: "dB(A)",
    filter: "range",
    critical: false,
    better: "lower",
  },
  rgb: { label: "Lighting", schema: ShortText, filter: "enum", critical: false },
});

export const FAN_ATTRIBUTES = defineAttributes("fan", "case_fan", {
  size_mm: {
    label: "Size",
    schema: z.literal([80, 92, 120, 140, 200]),
    unit: "mm",
    filter: "enum",
    critical: true,
  },
  pack_count: { label: "Fans per pack", schema: PositiveInt, filter: "enum", critical: true },
  connector: {
    label: "Connector",
    schema: z.enum(["3-pin", "4-pin PWM", "Molex", "proprietary"]),
    filter: "enum",
    critical: false,
  },
  airflow_cfm: {
    label: "Airflow",
    schema: PositiveNumber,
    unit: "CFM",
    filter: "range",
    critical: false,
    better: "higher",
  },
  noise_max_dba: {
    label: "Max noise",
    schema: PositiveNumber,
    unit: "dB(A)",
    filter: "range",
    critical: false,
    better: "lower",
  },
  max_rpm: {
    label: "Max speed",
    schema: PositiveInt,
    unit: "RPM",
    filter: "range",
    critical: false,
  },
  rgb: { label: "Lighting", schema: ShortText, filter: "enum", critical: false },
});
