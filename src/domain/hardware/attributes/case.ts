import { z } from "zod";
import { MotherboardFormFactor, PsuFormFactor, RadiatorSupport } from "../values";
import { defineAttributes } from "./define";
import { Millimetres, NonNegativeInt, PositiveInt, PositiveNumber, ShortText } from "./common";

export const CASE_ATTRIBUTES = defineAttributes("case", "case", {
  size_class: {
    label: "Size class",
    schema: z.enum([
      "Full tower",
      "Mid tower",
      "Mini tower",
      "Small form factor",
      "Desktop",
      "Open frame",
    ]),
    filter: "enum",
    critical: false,
  },
  motherboard_form_factors: {
    label: "Motherboard support",
    schema: z.array(MotherboardFormFactor).min(1),
    filter: "multi",
    critical: true,
  },
  back_connect_support: {
    label: "Rear-connector (BTF) board support",
    schema: z.boolean(),
    filter: "boolean",
    critical: false,
  },
  gpu_max_length_mm: {
    label: "Max GPU length",
    schema: Millimetres,
    unit: "mm",
    filter: "range",
    critical: true,
  },
  gpu_max_height_mm: {
    label: "Max GPU height",
    schema: Millimetres,
    unit: "mm",
    filter: "none",
    critical: false,
    description: "Only set when the manufacturer publishes a GPU height limit.",
  },
  expansion_slots: {
    label: "Expansion slots",
    schema: PositiveInt,
    unit: "slots",
    filter: "range",
    critical: true,
  },
  cpu_cooler_max_height_mm: {
    label: "Max CPU cooler height",
    schema: Millimetres,
    unit: "mm",
    filter: "range",
    critical: true,
  },
  psu_form_factors: {
    label: "PSU support",
    schema: z.array(PsuFormFactor).min(1),
    filter: "multi",
    critical: true,
  },
  psu_max_length_mm: {
    label: "Max PSU length",
    schema: Millimetres,
    unit: "mm",
    filter: "none",
    critical: true,
  },
  radiator_support: {
    label: "Radiator support",
    schema: RadiatorSupport,
    filter: "none",
    critical: true,
    description:
      "Supported radiator lengths per mounting position. Empty object = no radiator support.",
  },
  fan_mounts: { label: "Fan mounts", schema: NonNegativeInt, filter: "none", critical: true },
  included_fan_count: {
    label: "Included fans",
    schema: NonNegativeInt,
    filter: "range",
    critical: true,
  },
  drive_bays_35: { label: '3.5" bays', schema: NonNegativeInt, filter: "range", critical: true },
  drive_bays_25: { label: '2.5" mounts', schema: NonNegativeInt, filter: "range", critical: true },
  front_usb_c_count: {
    label: "Front USB-C ports",
    schema: NonNegativeInt,
    unit: "ports",
    filter: "range",
    critical: true,
  },
  front_usb3_count: {
    label: "Front USB 3 Type-A ports",
    schema: NonNegativeInt,
    unit: "ports",
    filter: "none",
    critical: true,
  },
  front_usb2_count: {
    label: "Front USB 2.0 ports",
    schema: NonNegativeInt,
    unit: "ports",
    filter: "none",
    critical: false,
  },
  length_mm: { label: "Depth", schema: Millimetres, unit: "mm", filter: "none", critical: false },
  width_mm: { label: "Width", schema: Millimetres, unit: "mm", filter: "none", critical: false },
  height_mm: { label: "Height", schema: Millimetres, unit: "mm", filter: "none", critical: false },
  volume_l: {
    label: "Volume",
    schema: PositiveNumber,
    unit: "L",
    filter: "range",
    critical: false,
  },
  side_panel: { label: "Side panel", schema: ShortText, filter: "enum", critical: false },
});
