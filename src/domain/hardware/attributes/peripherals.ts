import { z } from "zod";
import { DisplayPort, Isa, PanelType, PeripheralConnection } from "../values";
import { defineAttributes } from "./define";
import { PositiveInt, PositiveNumber, ShortText } from "./common";

export const OS_ATTRIBUTES = defineAttributes("os", "os", {
  family: {
    label: "Family",
    schema: z.enum(["Windows", "Linux", "Other"]),
    filter: "enum",
    critical: false,
  },
  edition: { label: "Edition", schema: ShortText, filter: "enum", critical: false },
  isa: { label: "Architecture", schema: Isa, filter: "enum", critical: true },
  min_memory_gb: {
    label: "Minimum memory",
    schema: PositiveNumber,
    unit: "GB",
    filter: "none",
    critical: true,
  },
  min_storage_gb: {
    label: "Minimum storage",
    schema: PositiveInt,
    unit: "GB",
    filter: "none",
    critical: true,
  },
  requires_tpm2: {
    label: "Requires TPM 2.0",
    schema: z.boolean(),
    filter: "boolean",
    critical: false,
  },
  license: { label: "License", schema: ShortText, filter: "enum", critical: false },
});

export const MONITOR_ATTRIBUTES = defineAttributes("monitor", "monitor", {
  size_in: {
    label: "Screen size",
    schema: PositiveNumber,
    unit: "in",
    filter: "range",
    critical: false,
  },
  width_px: {
    label: "Horizontal resolution",
    schema: PositiveInt,
    unit: "px",
    filter: "enum",
    critical: false,
  },
  height_px: {
    label: "Vertical resolution",
    schema: PositiveInt,
    unit: "px",
    filter: "enum",
    critical: false,
  },
  refresh_hz: {
    label: "Refresh rate",
    schema: PositiveInt,
    unit: "Hz",
    filter: "range",
    critical: false,
    better: "higher",
  },
  panel_type: { label: "Panel", schema: PanelType, filter: "enum", critical: false },
  inputs: { label: "Inputs", schema: z.array(DisplayPort).min(1), filter: "none", critical: true },
  adaptive_sync: { label: "Adaptive sync", schema: ShortText, filter: "enum", critical: false },
  hdr: { label: "HDR certification", schema: ShortText, filter: "enum", critical: false },
});

export const KEYBOARD_ATTRIBUTES = defineAttributes("keyboard", "keyboard", {
  connection: {
    label: "Connection",
    schema: PeripheralConnection,
    filter: "enum",
    critical: false,
  },
  layout: { label: "Layout", schema: ShortText, filter: "enum", critical: false },
  switch_type: { label: "Switches", schema: ShortText, filter: "enum", critical: false },
});

export const MOUSE_ATTRIBUTES = defineAttributes("mouse", "mouse", {
  connection: {
    label: "Connection",
    schema: PeripheralConnection,
    filter: "enum",
    critical: false,
  },
  max_dpi: {
    label: "Max DPI",
    schema: PositiveInt,
    unit: "DPI",
    filter: "range",
    critical: false,
    better: "higher",
  },
  weight_g: {
    label: "Weight",
    schema: PositiveNumber,
    unit: "g",
    filter: "range",
    critical: false,
  },
});

export const AUDIO_ATTRIBUTES = defineAttributes("audio", "audio", {
  type: {
    label: "Type",
    schema: z.enum(["headset", "headphones", "speakers", "earbuds"]),
    filter: "enum",
    critical: false,
  },
  connection: {
    label: "Connection",
    schema: PeripheralConnection,
    filter: "enum",
    critical: false,
  },
  microphone: { label: "Microphone", schema: z.boolean(), filter: "boolean", critical: false },
});

export const ACCESSORY_ATTRIBUTES = defineAttributes("accessory", "accessory", {
  kind: { label: "Kind", schema: ShortText, filter: "enum", critical: false },
  sata_power_connectors_used: {
    label: "SATA power connectors used",
    schema: z.int().nonnegative(),
    filter: "none",
    critical: false,
    description: "For hubs/controllers that draw from SATA power.",
  },
});
