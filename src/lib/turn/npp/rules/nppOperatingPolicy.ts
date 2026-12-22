/**
 * Pure operating-policy decisions for individually represented NPC corporations.
 *
 * Production policy and wage level are the same native levers an eligible player
 * CEO has. These rules read the company's cash, debt service, realized margin,
 * plant sell-through and inventory, delivered input availability, and staffing
 * fill so NPC managers respond to operations rather than price signals alone.
 * Steps are bounded and gated on persisted streaks so a single noisy turn does
 * not flip the whole workforce or production plan.
 */

export const NPP_OUTPUT_POLICY_MIN = -25;
export const NPP_OUTPUT_POLICY_MAX = 25;
export const NPP_OUTPUT_POLICY_DISTRESS_TARGET = -10;
export const NPP_OUTPUT_POLICY_INPUT_CAP = -4;
export const NPP_OUTPUT_SHORTAGE_SENSITIVITY = 75;

export const NPP_WAGE_DISTRESS_TARGET = 0.9;
export const NPP_WAGE_HIRING_TARGET = 1.1;
export const NPP_WAGE_BASELINE_TARGET = 1;
export const NPP_WAGE_GLUT_TARGET = 0.95;
export const NPP_WAGE_SHORTAGE_TARGET = 1.08;

export type NppOutputDirection = "expand" | "contract" | "hold";

export interface NppOutputPolicyInput {
  currentTarget: number | null | undefined;
  /** Output price-over-base shortage score; 1 is neutral. */
  shortageScore: number;
  /** Latest taken share of offered output, 0..1, or null without a fresh reading. */
  soldShare: number | null;
  /** Realized sector operating margin, percent. */
  marginPct: number;
  /** Consecutive loss turns persisted on the sector before this decision. */
  lossTurns: number;
  /** Consecutive low-fill turns persisted on the active market path. */
  lowFillTurns: number;
  /** Consecutive glut turns persisted on the sector. */
  demandIdleTurns: number;
  /** Peak input price-over-base ratio; 1 is neutral. */
  inputPressure: number;
  /** Delivered fill of the sector's input mix, 0..1, or null when unread. */
  inputAvailability: number | null;
  /** Staffed share of desired workers, 0..1, or null when unread. */
  labourStaffingFactor: number | null;
  /** True when the plant carries unsold output inventory. */
  holdingInventory: boolean;
  /** Operating cash is at or below the NPP cash reserve floor. */
  cashCrisis: boolean;
  /** Per-turn debt service meets or exceeds gross realized operating income. */
  debtDominant: boolean;
}

export interface NppOutputPolicyDecision {
  nextTarget: number;
  changed: boolean;
  direction: NppOutputDirection;
  reason: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function roundPolicy(value: number): number {
  return clamp(Math.round(value), NPP_OUTPUT_POLICY_MIN, NPP_OUTPUT_POLICY_MAX);
}

/** Output policy target from actual operations, stepped toward the desired posture. */
export function decideNppOutputPolicy(input: NppOutputPolicyInput): NppOutputPolicyDecision {
  const current = roundPolicy(finite(input.currentTarget) ? input.currentTarget : 0);
  const shortage = finite(input.shortageScore) && input.shortageScore > 0 ? input.shortageScore : 1;
  const sold = finite(input.soldShare) ? clamp(input.soldShare, 0, 1) : null;
  const inputAvailability = finite(input.inputAvailability)
    ? clamp(input.inputAvailability, 0, 1)
    : null;
  const staffing = finite(input.labourStaffingFactor)
    ? clamp(input.labourStaffingFactor, 0, 1)
    : null;
  const marginPct = finite(input.marginPct) ? input.marginPct : 0;
  const lossTurns = Math.max(0, finite(input.lossTurns) ? Math.floor(input.lossTurns) : 0);
  const lowFillTurns = Math.max(0, finite(input.lowFillTurns) ? Math.floor(input.lowFillTurns) : 0);
  const demandIdleTurns = Math.max(
    0,
    finite(input.demandIdleTurns) ? Math.floor(input.demandIdleTurns) : 0
  );
  const inputPressure =
    finite(input.inputPressure) && input.inputPressure > 0 ? input.inputPressure : 1;

  const sustainedWeak = lowFillTurns >= 2 || demandIdleTurns >= 2;
  const unsoldStock = input.holdingInventory && sold != null && sold < 0.6;
  const distress = input.cashCrisis || input.debtDominant || (lossTurns >= 3 && marginPct < 0);

  let desired = current;
  let reason = "hold";

  if (distress) {
    desired =
      current <= NPP_OUTPUT_POLICY_DISTRESS_TARGET ? current : NPP_OUTPUT_POLICY_DISTRESS_TARGET;
    reason = input.debtDominant
      ? "debt_service"
      : input.cashCrisis
        ? "cash_floor"
        : "sustained_losses";
  } else if (sustainedWeak || unsoldStock || (sold != null && sold < 0.45) || shortage <= 0.85) {
    // Demand weakness contracts through lower growth and mothballing, not a
    // negative production target: lean-ops cuts inputs faster than output and
    // deepens an economy-wide glut.
    desired = 0;
    reason = unsoldStock
      ? "unsold_inventory"
      : sold != null && sold < 0.45
        ? "weak_demand"
        : sustainedWeak
          ? "weak_demand"
          : "glut_signal";
  } else if (
    (inputAvailability != null && inputAvailability < 0.75) ||
    (inputPressure >= 1.3 && marginPct < 8)
  ) {
    desired = Math.min(current, NPP_OUTPUT_POLICY_INPUT_CAP);
    reason =
      inputAvailability != null && inputAvailability < 0.75
        ? "input_shortage"
        : "input_cost_pressure";
  } else if (staffing != null && staffing < 0.85) {
    desired = Math.min(current, 0);
    reason = "labour_shortage";
  } else {
    const inputsClear = inputAvailability == null || inputAvailability >= 0.9;
    const staffedEnough = staffing == null || staffing >= 0.95;
    const soldOut = sold != null && sold >= 0.9;
    const priceShortage = shortage >= 1.1;
    const pricedShortage = sold == null && shortage >= 1.2;
    if ((soldOut && priceShortage && marginPct >= 0) || (pricedShortage && marginPct >= 5)) {
      if (inputsClear && staffedEnough) {
        desired = Math.max(
          0,
          Math.min(
            NPP_OUTPUT_POLICY_MAX,
            Math.round((shortage - 1) * NPP_OUTPUT_SHORTAGE_SENSITIVITY)
          )
        );
        reason = "sold_out_shortage";
      } else {
        desired = Math.min(current, 0);
        reason = !inputsClear ? "input_shortage" : "labour_shortage";
      }
    } else if (sold != null && sold >= 0.85 && marginPct < 5 && shortage < 1.05) {
      desired = Math.min(current, 0);
      reason = "thin_margin";
    }
  }

  if (desired === current) {
    return { nextTarget: current, changed: false, direction: "hold", reason };
  }
  return {
    nextTarget: roundPolicy(desired),
    changed: true,
    direction: desired > current ? "expand" : "contract",
    reason,
  };
}

export interface NppWageDecisionInput {
  currentLevel: number | null | undefined;
  marginCategory: "loss" | "thin" | "healthy" | "strong";
  shortageScore: number;
  soldShare: number | null;
  chronicLowFill: boolean;
  labourStaffingFactor: number | null;
  workers: number | null;
  workersDesired: number | null;
  productionPolicy: number | null;
  lossTurns: number;
  cashCrisis: boolean;
  debtDominant: boolean;
}

export interface NppWageDecision {
  target: number;
  reason: string;
}

/**
 * Wage target for one active sector: pay up to fill vacancies, hold while
 * understaffed, or cut only when sustained losses, cash stress or weak demand
 * justify contraction.
 */
export function decideNppWageTarget(input: NppWageDecisionInput): NppWageDecision {
  const staffing = finite(input.labourStaffingFactor)
    ? clamp(input.labourStaffingFactor, 0, 1)
    : null;
  const workers = finite(input.workers) ? Math.max(0, input.workers) : null;
  const desiredWorkers = finite(input.workersDesired) ? Math.max(0, input.workersDesired) : null;
  const shortage = finite(input.shortageScore) && input.shortageScore > 0 ? input.shortageScore : 1;
  const lossTurns = Math.max(0, finite(input.lossTurns) ? Math.floor(input.lossTurns) : 0);
  const outputTarget = finite(input.productionPolicy) ? input.productionPolicy : 0;
  const understaffed =
    (staffing != null && staffing < 0.98) ||
    (workers != null &&
      desiredWorkers != null &&
      desiredWorkers >= workers + 1 &&
      desiredWorkers > workers * 1.05);
  const distress =
    input.cashCrisis ||
    input.debtDominant ||
    (outputTarget < 0 && (lossTurns >= 2 || input.marginCategory === "loss")) ||
    lossTurns >= 6;

  if (distress) {
    return {
      target: NPP_WAGE_DISTRESS_TARGET,
      reason: input.debtDominant
        ? "debt_service"
        : input.cashCrisis
          ? "cash_floor"
          : "sustained_distress",
    };
  }
  if (understaffed) {
    return {
      target: input.marginCategory === "loss" ? NPP_WAGE_BASELINE_TARGET : NPP_WAGE_HIRING_TARGET,
      reason: "labour_shortage",
    };
  }
  if (input.chronicLowFill || input.marginCategory === "loss" || shortage <= 0.85) {
    return { target: NPP_WAGE_GLUT_TARGET, reason: "weak_demand" };
  }
  if (
    shortage >= 1.15 &&
    (input.marginCategory === "healthy" || input.marginCategory === "strong")
  ) {
    return { target: NPP_WAGE_SHORTAGE_TARGET, reason: "output_shortage" };
  }
  return { target: NPP_WAGE_BASELINE_TARGET, reason: "baseline" };
}

export interface NppInputAvailabilityEntry {
  commodity: string;
  rate: number;
}

/**
 * Delivered fill of a sector's input mix from the latest state availability
 * readings, or null when no input has a fresh reading.
 */
export function nppSectorInputAvailability(
  inputs: readonly NppInputAvailabilityEntry[],
  availabilityOf: ((commodity: string) => number | null | undefined) | undefined
): number | null {
  if (!availabilityOf || inputs.length === 0) return null;
  let weighted = 0;
  let total = 0;
  for (const input of inputs) {
    const value = availabilityOf(input.commodity);
    if (!finite(value) || !(input.rate > 0)) continue;
    weighted += clamp(value, 0, 1) * input.rate;
    total += input.rate;
  }
  return total > 0 ? weighted / total : null;
}
