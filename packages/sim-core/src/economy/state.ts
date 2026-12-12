import type { EconomyRuntime } from "./types";

function padId(prefix: string, n: number): string {
  return `${prefix}${String(n).padStart(6, "0")}`;
}

export function allocateLaggedEffectId(runtime: EconomyRuntime): string {
  return padId("ECOFX", runtime.counters.nextLaggedEffectId++);
}

export function allocateEconomicShockId(runtime: EconomyRuntime): string {
  return padId("ECOS", runtime.counters.nextEconomicShockId++);
}
