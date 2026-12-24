import { describe, expect, it } from "vitest";
import {
  planNpcCoalitionProvisionAmendment,
  type CoalitionPolicyOptionLike,
} from "./coalitionAmendment";

const FISCAL_OPTIONS: CoalitionPolicyOptionLike[] = [
  { id: "l0", name: "No Fiscal Rule", effectDirection: -1, economic: -3, social: 0 },
  { id: "l1", name: "Debt Ceiling", effectDirection: -1, economic: -1.5, social: 0 },
  { id: "l2", name: "Medium-Term Framework", effectDirection: 0, economic: 0, social: 0 },
  { id: "l3", name: "Stabilising Rule", effectDirection: 1, economic: 1.5, social: 0 },
  { id: "l4", name: "Constitutional Budget Rule", effectDirection: 1, economic: 3, social: 0 },
];

describe("planNpcCoalitionProvisionAmendment", () => {
  it("moves an extreme fiscal provision one step toward the moderate option", () => {
    const plan = planNpcCoalitionProvisionAmendment({
      concern: "cost",
      provisions: [
        {
          type: "policy",
          legislationTypeId: "ter.economy.fiscal.primary",
          policyOptionId: "l4",
          effectDirection: 1,
          economic: 3,
          social: 0,
        },
      ],
      optionsByTypeId: { "ter.economy.fiscal.primary": FISCAL_OPTIONS },
    });
    expect(plan).toMatchObject({
      provisionIndex: 0,
      legislationTypeId: "ter.economy.fiscal.primary",
      from: { optionId: "l4", name: "Constitutional Budget Rule" },
      to: { optionId: "l3", name: "Stabilising Rule", effectDirection: 1, economic: 1.5 },
    });
  });

  it("returns no change for review concerns, the moderate option, or missing ladders", () => {
    const provisions = [{ legislationTypeId: "ter.economy.fiscal.primary", policyOptionId: "l2" }];
    expect(
      planNpcCoalitionProvisionAmendment({
        concern: "review",
        provisions: [{ legislationTypeId: "ter.economy.fiscal.primary", policyOptionId: "l4" }],
        optionsByTypeId: { "ter.economy.fiscal.primary": FISCAL_OPTIONS },
      })
    ).toBeNull();
    expect(
      planNpcCoalitionProvisionAmendment({
        concern: "scope",
        provisions,
        optionsByTypeId: { "ter.economy.fiscal.primary": FISCAL_OPTIONS },
      })
    ).toBeNull();
    expect(
      planNpcCoalitionProvisionAmendment({
        concern: "cost",
        provisions: [{ legislationTypeId: "unknown", policyOptionId: "l4" }],
        optionsByTypeId: {},
      })
    ).toBeNull();
  });

  it("skips the option already in force and non-ladder provisions", () => {
    const provisions = [
      { type: "tariff", legislationTypeId: "ter.economy.fiscal.primary", policyOptionId: "l4" },
      {
        type: "policy",
        legislationTypeId: "ter.economy.fiscal.primary",
        policyOptionId: "rate:12",
        proposedRate: 12,
      },
      {
        legislationTypeId: "ter.economy.fiscal.primary",
        policyOptionId: "l3",
        currentPolicyOptionIdSnapshot: "l2",
      },
    ];
    expect(
      planNpcCoalitionProvisionAmendment({
        concern: "cost",
        provisions,
        optionsByTypeId: { "ter.economy.fiscal.primary": FISCAL_OPTIONS },
      })
    ).toBeNull();
    const plan = planNpcCoalitionProvisionAmendment({
      concern: "scope",
      provisions: [{ legislationTypeId: "ter.economy.fiscal.primary", policyOptionId: "l0" }],
      optionsByTypeId: { "ter.economy.fiscal.primary": FISCAL_OPTIONS },
    });
    expect(plan?.to.optionId).toBe("l1");
    expect(plan?.provisionIndex).toBe(0);
  });
});
