import { describe, expect, it } from "vitest";
import {
  applyCatalogueProvisionsToMeta,
  mergeProvisionsById,
  operativeOptionId,
} from "./operative-law";

describe("operative law helpers", () => {
  it("replaces matching provisionId on amendment merge", () => {
    const merged = mergeProvisionsById(
      [
        { provisionId: "PROV_MINIMUM_WAGE", optionId: "commission_recommendation" },
        { lever: "tax_progressivity", delta: 0.1 },
      ],
      [{ provisionId: "PROV_MINIMUM_WAGE", optionId: "living_wage_floor" }],
    );
    expect(merged.filter((p) => p.provisionId === "PROV_MINIMUM_WAGE")).toHaveLength(1);
    expect(merged.find((p) => p.provisionId === "PROV_MINIMUM_WAGE")?.optionId).toBe(
      "living_wage_floor",
    );
    expect(merged.some((p) => p.lever === "tax_progressivity")).toBe(true);
  });

  it("writes currentProvisionOptions on catalogue enact", () => {
    const { meta } = applyCatalogueProvisionsToMeta({
      meta: {},
      provisions: [{ provisionId: "PROV_MINIMUM_WAGE", optionId: "living_wage_floor" }],
      lawId: "law-1",
      lawTitle: "Living Wage Bill",
      enactedDate: "2028-06-01",
    });
    expect(operativeOptionId(meta, "PROV_MINIMUM_WAGE")).toBe("living_wage_floor");
    expect((meta.pendingEconomyPolicy as unknown[]).length).toBe(1);
  });
});
