import { z } from "zod";
import { PsuEfficiency, PsuFormFactor, PsuModularity } from "../values";
import { defineAttributes } from "./define";
import { Millimetres, NonNegativeInt, PositiveInt, ShortText, Watts } from "./common";

export const PSU_ATTRIBUTES = defineAttributes("psu", "psu", {
  wattage_w: { label: "Wattage", schema: Watts, unit: "W", filter: "range", critical: true },
  form_factor: { label: "Form factor", schema: PsuFormFactor, filter: "enum", critical: true },
  efficiency: {
    label: "Efficiency rating",
    schema: PsuEfficiency,
    filter: "enum",
    critical: false,
  },
  atx_version: {
    label: "ATX specification",
    schema: z.string().regex(/^\d\.\d{1,2}$/),
    filter: "enum",
    critical: true,
    description: 'Intel ATX12V/ATX specification version the unit conforms to, e.g. "3.1".',
  },
  modular: { label: "Modularity", schema: PsuModularity, filter: "enum", critical: false },
  length_mm: { label: "Length", schema: Millimetres, unit: "mm", filter: "range", critical: true },
  eps_8pin_count: {
    label: "EPS 8-pin (4+4) CPU connectors",
    schema: NonNegativeInt,
    filter: "enum",
    critical: true,
  },
  pcie_8pin_count: {
    label: "PCIe 8-pin (6+2) connectors",
    schema: NonNegativeInt,
    filter: "enum",
    critical: true,
  },
  "12v_2x6_count": {
    label: "12V-2x6 / 12VHPWR connectors",
    schema: NonNegativeInt,
    filter: "enum",
    critical: true,
  },
  sata_count: {
    label: "SATA power connectors",
    schema: NonNegativeInt,
    filter: "range",
    critical: true,
    better: "higher",
  },
  molex_count: {
    label: "Molex connectors",
    schema: NonNegativeInt,
    filter: "none",
    critical: false,
  },
  fan_size_mm: {
    label: "Fan size",
    schema: PositiveInt,
    unit: "mm",
    filter: "enum",
    critical: false,
  },
  warranty_years: {
    label: "Warranty",
    schema: PositiveInt,
    unit: "years",
    filter: "enum",
    critical: false,
    better: "higher",
  },
  protections: {
    label: "Protections",
    schema: z.array(ShortText).min(1),
    filter: "none",
    critical: false,
  },
});
