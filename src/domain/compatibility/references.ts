import type { RuleReference } from "./types";

/**
 * Normative references cited by rules. Rules cite the standard that defines the constraint; the
 * concrete values always come from each product's own specification data (with provenance).
 */
export const REFERENCES = {
  manufacturerSpecs: {
    title: "Component manufacturer specifications, manuals and support lists",
    publisher: "Component manufacturers",
  },
  atxPsuDesignGuide: {
    title: "ATX Version 3 Multi Rail Desktop Platform Power Supply Design Guide",
    publisher: "Intel",
  },
  atxMotherboard: {
    title: "ATX / microATX / Mini-ITX form factor specifications",
    publisher: "Intel",
  },
  pcieCem: {
    title: "PCI Express Card Electromechanical (CEM) Specification",
    publisher: "PCI-SIG",
  },
  m2: { title: "PCI Express M.2 Specification", publisher: "PCI-SIG" },
  jedecMemory: {
    title: "JEDEC DDR4 (JESD79-4) / DDR5 (JESD79-5) SDRAM standards",
    publisher: "JEDEC",
  },
  amdPowerDefinitions: { title: "AMD Ryzen processor TDP and PPT definitions", publisher: "AMD" },
  frontPanelIo: {
    title: "Front Panel I/O Connectivity Design Guide (USB 3.x / USB-C headers)",
    publisher: "Intel",
  },
  windows11Requirements: {
    title: "Windows 11 specifications and system requirements",
    publisher: "Microsoft",
    url: "https://www.microsoft.com/en-us/windows/windows-11-specifications",
  },
  displayStandards: {
    title: "DisplayPort (VESA) and HDMI (HDMI Forum) specifications",
    publisher: "VESA / HDMI Forum",
  },
} as const satisfies Record<string, RuleReference>;
