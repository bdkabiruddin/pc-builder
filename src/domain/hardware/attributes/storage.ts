import { z } from "zod";
import {
  M2Size,
  PcieGen,
  PcieLanes,
  StorageFormFactor,
  StorageInterface,
  StorageType,
} from "../values";
import { defineAttributes } from "./define";
import { PositiveInt, ShortText } from "./common";

export const STORAGE_ATTRIBUTES = defineAttributes("storage", "storage", {
  type: { label: "Type", schema: StorageType, filter: "enum", critical: true },
  form_factor: { label: "Form factor", schema: StorageFormFactor, filter: "enum", critical: true },
  m2_size: { label: "M.2 size", schema: M2Size, filter: "enum", critical: true },
  interface: { label: "Interface", schema: StorageInterface, filter: "enum", critical: true },
  pcie_gen: { label: "PCIe generation", schema: PcieGen, filter: "enum", critical: true },
  pcie_lanes: { label: "PCIe lanes", schema: PcieLanes, filter: "enum", critical: false },
  capacity_gb: {
    label: "Capacity",
    schema: PositiveInt,
    unit: "GB",
    filter: "range",
    critical: true,
    better: "higher",
  },
  read_mbps: {
    label: "Sequential read",
    schema: PositiveInt,
    unit: "MB/s",
    filter: "range",
    critical: false,
    better: "higher",
  },
  write_mbps: {
    label: "Sequential write",
    schema: PositiveInt,
    unit: "MB/s",
    filter: "range",
    critical: false,
    better: "higher",
  },
  endurance_tbw: {
    label: "Endurance",
    schema: PositiveInt,
    unit: "TBW",
    filter: "range",
    critical: false,
    better: "higher",
  },
  nand_type: { label: "NAND type", schema: ShortText, filter: "enum", critical: false },
  dram_cache: { label: "DRAM cache", schema: z.boolean(), filter: "boolean", critical: false },
  rpm: {
    label: "Spindle speed",
    schema: PositiveInt,
    unit: "RPM",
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
});
