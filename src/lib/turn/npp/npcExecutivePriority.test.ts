import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { platformAxisVector } from "@/lib/countries/ter/politics/rules";
import { processNpcPresidentialPriorities } from "./npcExecutiveHost";

const PLATFORM = { ISS_LABOR: 1, ISS_WELFARE: 1, ISS_OWNERSHIP: 1, ISS_TRADE: -1 };

function fixture(options: { isNPP?: boolean; includeAligned?: boolean } = {}) {
  const { db, memory } = createTransactionalMemoryDb();
  const presidentNppId = new ObjectId();
  const axis = platformAxisVector(PLATFORM);
  const alignedBillId = new ObjectId();
  const opposedBillId = new ObjectId();
  memory.seed("gameState", [
    { _id: "current", preset: "2028-default", startingYear: 2028, currentTurn: 48 },
  ]);
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "president",
      isNPP: options.isNPP !== false,
      nppId: presidentNppId,
      characterId: options.isNPP === false ? new ObjectId() : null,
      party: "4",
    },
  ]);
  memory.seed("npps", [{ _id: presidentNppId, countryId: "TER", retiredAt: null, party: "4" }]);
  memory.seed("politicalParties", [
    { countryId: "TER", sequentialId: 4, issuePositions: PLATFORM },
  ]);
  memory.seed("legislationTypes", [
    {
      _id: "ter.test.primary",
      policyOptions: [
        {
          id: "l3",
          economic: axis.economic,
          social: axis.social,
          effectDirection: 1,
        },
        {
          id: "l0",
          economic: -axis.economic,
          social: -axis.social,
          effectDirection: -1,
        },
      ],
    },
  ]);
  const bills = [
    {
      _id: opposedBillId,
      countryId: "TER",
      status: "proposed",
      floorLeadershipGate: true,
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      proposedAt: new Date("2026-12-20T00:00:00Z"),
      legislationTypeId: "ter.test.primary",
      provisions: [
        {
          type: "policy",
          legislationTypeId: "ter.test.primary",
          policyOptionId: "l0",
          effectDirection: -1,
          economic: -axis.economic,
          social: -axis.social,
        },
      ],
    },
  ];
  if (options.includeAligned !== false) {
    bills.push({
      _id: alignedBillId,
      countryId: "TER",
      status: "proposed",
      floorLeadershipGate: true,
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      proposedAt: new Date("2026-12-21T00:00:00Z"),
      legislationTypeId: "ter.test.primary",
      provisions: [
        {
          type: "policy",
          legislationTypeId: "ter.test.primary",
          policyOptionId: "l3",
          effectDirection: 1,
          economic: axis.economic,
          social: axis.social,
        },
      ],
    });
  }
  memory.seed("bills", bills);
  return { db, alignedBillId, opposedBillId };
}

describe("processNpcPresidentialPriorities", () => {
  it("designates the pending bill aligned with the NPC President's platform", async () => {
    const { db, alignedBillId, opposedBillId } = fixture();
    const now = new Date("2026-12-24T00:00:00Z");
    const result = await processNpcPresidentialPriorities(db, {
      now,
      currentTurn: 48,
      maxBills: 3,
    });
    expect(result.designated).toBe(1);
    const aligned = await db.collection("bills").findOne({ _id: alignedBillId });
    const opposed = await db.collection("bills").findOne({ _id: opposedBillId });
    expect(aligned?.terenaPriority?.year).toBe(2028);
    expect(opposed?.terenaPriority).toBeUndefined();
  });

  it("leaves the agenda alone for a human President and when no bill aligns", async () => {
    const human = fixture({ isNPP: false });
    expect(
      (
        await processNpcPresidentialPriorities(human.db, {
          now: new Date("2026-12-24T00:00:00Z"),
          currentTurn: 48,
          maxBills: 3,
        })
      ).designated
    ).toBe(0);
    const unaligned = fixture({ includeAligned: false });
    expect(
      (
        await processNpcPresidentialPriorities(unaligned.db, {
          now: new Date("2026-12-24T00:00:00Z"),
          currentTurn: 48,
          maxBills: 3,
        })
      ).designated
    ).toBe(0);
    expect(
      (await unaligned.db.collection("bills").findOne({ _id: unaligned.opposedBillId }))
        ?.terenaPriority
    ).toBeUndefined();
  });
});
