import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { loadTerenaProcessingBills } from "./processingQualification";
import { isTerenaOpeningFiscalProposal } from "./rules/fiscalContinuation";

describe("persisted fiscal qualification evidence", () => {
  it("distinguishes enacted supply from an ineffective signed bill after the actual projected read", async () => {
    const db = createInMemoryDb();
    const bill = {
      _id: new ObjectId(),
      countryId: "TER",
      category: "appropriations",
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      status: "signed",
      provisions: [],
      supplyPlan: {
        kind: "annual",
        periodStart: 1,
        lines: [],
        terenaCashPolicy: "TER-DEV-FISCAL-1",
      },
    };
    db.seed("bills", [
      { ...bill, supplyOutcome: "enacted" },
      { ...bill, _id: new ObjectId(), supplyOutcome: "ineligible" },
      { ...bill, _id: new ObjectId(), status: "failed" },
    ]);
    const rows = await loadTerenaProcessingBills(db as unknown as Db);
    expect(rows).toHaveLength(2);
    expect(rows.map(isTerenaOpeningFiscalProposal)).toEqual([true, false]);
    expect(await db.collection("bills").countDocuments()).toBe(3);
  });
});
