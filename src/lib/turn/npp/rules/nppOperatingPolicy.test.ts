import { describe, expect, it } from "vitest";
import {
  decideNppOutputPolicy,
  decideNppWageTarget,
  nppSectorInputAvailability,
  NPP_OUTPUT_POLICY_DISTRESS_TARGET,
  NPP_OUTPUT_POLICY_INPUT_CAP,
  type NppOutputPolicyInput,
  type NppWageDecisionInput,
} from "./nppOperatingPolicy";

const baseOutput: NppOutputPolicyInput = {
  currentTarget: 0,
  shortageScore: 1,
  soldShare: 0.9,
  marginPct: 12,
  lossTurns: 0,
  lowFillTurns: 0,
  demandIdleTurns: 0,
  inputPressure: 1,
  inputAvailability: 0.95,
  labourStaffingFactor: 1,
  holdingInventory: false,
  cashCrisis: false,
  debtDominant: false,
};

const baseWage: NppWageDecisionInput = {
  currentLevel: 1,
  marginCategory: "healthy",
  shortageScore: 1,
  soldShare: 0.9,
  chronicLowFill: false,
  labourStaffingFactor: 1,
  workers: 100,
  workersDesired: 100,
  productionPolicy: 0,
  lossTurns: 0,
  cashCrisis: false,
  debtDominant: false,
};

describe("NPP operating policy rules", () => {
  it("contracts output to lean operations under debt service or a cash crisis", () => {
    const debt = decideNppOutputPolicy({ ...baseOutput, debtDominant: true });
    expect(debt.changed).toBe(true);
    expect(debt.direction).toBe("contract");
    expect(debt.nextTarget).toBe(NPP_OUTPUT_POLICY_DISTRESS_TARGET);
    expect(debt.reason).toBe("debt_service");

    const sustained = decideNppOutputPolicy({
      ...baseOutput,
      currentTarget: -4,
      cashCrisis: true,
    });
    expect(sustained.nextTarget).toBe(NPP_OUTPUT_POLICY_DISTRESS_TARGET);
    expect(sustained.reason).toBe("cash_floor");
    const deeper = decideNppOutputPolicy({
      ...baseOutput,
      currentTarget: -20,
      cashCrisis: true,
    });
    expect(deeper.changed).toBe(false);
  });

  it("cuts into lean operations only after weak demand persists", () => {
    const oneMiss = decideNppOutputPolicy({
      ...baseOutput,
      soldShare: 0.7,
      lowFillTurns: 1,
    });
    expect(oneMiss.changed).toBe(false);

    const persistent = decideNppOutputPolicy({
      ...baseOutput,
      currentTarget: 4,
      soldShare: 0.55,
      lowFillTurns: 2,
      holdingInventory: true,
    });
    expect(persistent.changed).toBe(true);
    expect(persistent.direction).toBe("contract");
    expect(persistent.nextTarget).toBe(0);
    expect(persistent.reason).toBe("unsold_inventory");

    const glut = decideNppOutputPolicy({
      ...baseOutput,
      currentTarget: 8,
      soldShare: 0.5,
      lowFillTurns: 2,
    });
    expect(glut.direction).toBe("contract");
    expect(glut.nextTarget).toBe(0);
    expect(glut.reason).toBe("weak_demand");
    const alreadyNeutral = decideNppOutputPolicy({
      ...baseOutput,
      currentTarget: 0,
      shortageScore: 0.7,
      soldShare: null,
    });
    expect(alreadyNeutral.changed).toBe(false);
  });

  it("trims procurement-driven output when inputs are short or too costly", () => {
    const shortfall = decideNppOutputPolicy({
      ...baseOutput,
      inputAvailability: 0.6,
    });
    expect(shortfall.direction).toBe("contract");
    expect(shortfall.nextTarget).toBe(NPP_OUTPUT_POLICY_INPUT_CAP);
    expect(shortfall.reason).toBe("input_shortage");

    const costly = decideNppOutputPolicy({
      ...baseOutput,
      currentTarget: -2,
      marginPct: 4,
      inputPressure: 1.4,
    });
    expect(costly.reason).toBe("input_cost_pressure");
    expect(costly.nextTarget).toBe(NPP_OUTPUT_POLICY_INPUT_CAP);
  });

  it("expands sold-out output only when margins, inputs and staffing support it", () => {
    const expand = decideNppOutputPolicy({
      ...baseOutput,
      soldShare: 0.98,
      shortageScore: 1.2,
      marginPct: 15,
    });
    expect(expand.changed).toBe(true);
    expect(expand.direction).toBe("expand");
    expect(expand.nextTarget).toBe(15);
    expect(expand.reason).toBe("sold_out_shortage");

    const unstaffed = decideNppOutputPolicy({
      ...baseOutput,
      soldShare: 0.98,
      shortageScore: 1.2,
      marginPct: 15,
      labourStaffingFactor: 0.9,
    });
    expect(unstaffed.direction).toBe("hold");
    expect(unstaffed.reason).toBe("labour_shortage");

    const unread = decideNppOutputPolicy({
      ...baseOutput,
      soldShare: 0.98,
      shortageScore: 1.2,
      marginPct: 15,
      inputAvailability: null,
      labourStaffingFactor: null,
    });
    expect(unread.nextTarget).toBe(15);
  });

  it("weights input availability by the sector input mix", () => {
    expect(nppSectorInputAvailability([], () => 0.5)).toBeNull();
    expect(nppSectorInputAvailability([{ commodity: "steel", rate: 1 }], undefined)).toBeNull();
    const value = nppSectorInputAvailability(
      [
        { commodity: "steel", rate: 3 },
        { commodity: "energy", rate: 1 },
      ],
      (commodity) => (commodity === "steel" ? 0.4 : 1)
    );
    expect(value).toBeCloseTo(0.55, 6);
  });
});

describe("NPP wage and hiring rules", () => {
  it("pays up when vacancies are unfilled", () => {
    const understaffed = decideNppWageTarget({
      ...baseWage,
      labourStaffingFactor: 0.85,
      workers: 80,
      workersDesired: 100,
    });
    expect(understaffed.target).toBe(1.1);
    expect(understaffed.reason).toBe("labour_shortage");

    const lossMaking = decideNppWageTarget({
      ...baseWage,
      marginCategory: "loss",
      labourStaffingFactor: 0.85,
    });
    expect(lossMaking.target).toBe(1);
  });

  it("cuts wages under sustained distress and weak demand", () => {
    expect(decideNppWageTarget({ ...baseWage, cashCrisis: true }).target).toBe(0.9);
    expect(decideNppWageTarget({ ...baseWage, debtDominant: true }).target).toBe(0.9);
    expect(
      decideNppWageTarget({
        ...baseWage,
        productionPolicy: -6,
        lossTurns: 3,
        marginCategory: "loss",
      }).target
    ).toBe(0.9);
    expect(decideNppWageTarget({ ...baseWage, chronicLowFill: true }).target).toBe(0.95);
    expect(decideNppWageTarget({ ...baseWage, shortageScore: 0.8 }).target).toBe(0.95);
  });

  it("keeps the existing shortage premium and baseline behavior", () => {
    expect(
      decideNppWageTarget({
        ...baseWage,
        shortageScore: 1.3,
        marginCategory: "strong",
      }).target
    ).toBe(1.08);
    expect(decideNppWageTarget(baseWage).target).toBe(1);
  });
});
