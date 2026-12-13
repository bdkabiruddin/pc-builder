import type { CompatibilityRule } from "../rule";
import {
  caseBoardFormFactorRule,
  fanHeadersRule,
  fanMountsRule,
  frontPanelHeadersRule,
} from "./case";
import {
  coolerCapacityRule,
  coolerHeightRule,
  coolerRamClearanceRule,
  coolerSocketRule,
  radiatorFitRule,
} from "./cooling";
import { cpuBoardPowerLimitRule, cpuBoardSupportRule, cpuSocketRule } from "./cpu-motherboard";
import { displayOutputRule, gpuBoardSlotRule, gpuCaseLengthRule, gpuCaseSlotsRule } from "./gpu";
import {
  memoryCapacityRule,
  memoryEccRule,
  memoryFormFactorRule,
  memoryPopulationRule,
  memoryProfileRule,
  memorySlotsRule,
  memorySpeedRule,
  memoryTypeRule,
} from "./memory";
import {
  psuCapacityRule,
  psuCaseFitRule,
  psuCpuConnectorsRule,
  psuGpuConnectorsRule,
  psuGpuRecommendationRule,
  psuSataConnectorsRule,
} from "./power";
import { monitorConnectivityRule, osRequirementsRule } from "./software-display";
import { driveBaysRule, m2AllocationRule, sataPortsRule } from "./storage";

/** The default rule catalogue, in evaluation/display order. */
export const DEFAULT_RULES: readonly CompatibilityRule[] = [
  cpuSocketRule,
  cpuBoardSupportRule,
  cpuBoardPowerLimitRule,
  memoryTypeRule,
  memoryFormFactorRule,
  memorySlotsRule,
  memoryCapacityRule,
  memorySpeedRule,
  memoryEccRule,
  memoryPopulationRule,
  memoryProfileRule,
  coolerSocketRule,
  coolerHeightRule,
  radiatorFitRule,
  coolerRamClearanceRule,
  coolerCapacityRule,
  gpuCaseLengthRule,
  gpuCaseSlotsRule,
  gpuBoardSlotRule,
  displayOutputRule,
  psuCapacityRule,
  psuGpuRecommendationRule,
  psuGpuConnectorsRule,
  psuCpuConnectorsRule,
  psuSataConnectorsRule,
  psuCaseFitRule,
  m2AllocationRule,
  sataPortsRule,
  driveBaysRule,
  caseBoardFormFactorRule,
  frontPanelHeadersRule,
  fanMountsRule,
  fanHeadersRule,
  osRequirementsRule,
  monitorConnectivityRule,
];
