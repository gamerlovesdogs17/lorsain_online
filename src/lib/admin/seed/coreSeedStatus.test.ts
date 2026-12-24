import { beforeEach, describe, expect, it, vi } from "vitest";
import { readCoreSeedStatus } from "./coreSeedStatus";

const collections = vi.hoisted(() => ({
  states: vi.fn(),
  federalBudget: vi.fn(),
  stateBudgets: vi.fn(),
  formulaGrants: vi.fn(),
}));

vi.mock("@/lib/db/repositories/states", () => ({ statesCollection: collections.states }));
vi.mock("@/lib/db/repositories/federalBudget", () => ({
  federalBudgetCollection: collections.federalBudget,
}));
vi.mock("@/lib/db/repositories/stateBudgets", () => ({
  stateBudgetsCollection: collections.stateBudgets,
}));
vi.mock("@/lib/db/repositories/formulaGrants", () => ({
  formulaGrantsCollection: collections.formulaGrants,
}));

function counting(value: number) {
  return { countDocuments: vi.fn().mockResolvedValue(value) };
}

describe("readCoreSeedStatus", () => {
  beforeEach(() => {
    collections.states.mockReturnValue(counting(0));
    collections.federalBudget.mockReturnValue(counting(0));
    collections.stateBudgets.mockReturnValue(counting(0));
    collections.formulaGrants.mockReturnValue(counting(0));
  });

  it("reports complete when states and all budget collections exist", async () => {
    collections.states.mockReturnValue(counting(24));
    collections.federalBudget.mockReturnValue(counting(1));
    collections.stateBudgets.mockReturnValue(counting(24));
    collections.formulaGrants.mockReturnValue(counting(24));

    const status = await readCoreSeedStatus({} as never);

    expect(status.complete).toBe(true);
    expect(status.budgetsSeeded).toBe(true);
    expect(status.stateCount).toBe(24);
  });

  it("reports incomplete when a budget collection is missing even with states", async () => {
    collections.states.mockReturnValue(counting(24));
    collections.federalBudget.mockReturnValue(counting(1));
    collections.stateBudgets.mockReturnValue(counting(0));
    collections.formulaGrants.mockReturnValue(counting(24));

    const status = await readCoreSeedStatus({} as never);

    expect(status.complete).toBe(false);
    expect(status.budgetsSeeded).toBe(false);
  });

  it("reports incomplete on an empty database", async () => {
    const status = await readCoreSeedStatus({} as never);
    expect(status.complete).toBe(false);
    expect(status.stateCount).toBe(0);
  });
});
