import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { readProvincialDisplayData } from "./provincialAssemblyRead";

describe("provincial assembly display data", () => {
  it("includes archived decided motions in the province voting record", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    memory.seed("gameState", [{ _id: "current", currentTurn: 50, startingYear: 2028 }]);
    memory.seed("statePartyOrg", []);
    memory.seed("npps", []);
    memory.seed("characters", []);
    memory.seed("politicalParties", []);
    memory.seed("countryGameStates", [
      { _id: "TER", countryId: "TER" },
      {
        _id: "provincial-motion-archive:archived-motion-1",
        countryId: "TER",
        kind: "provincial-motion-archive",
        provinceId: "P01",
        motionId: "archived-motion-1",
        archivedTurn: 50,
        archivedAt: new Date("2028-03-27T00:00:00Z"),
        motion: {
          id: "archived-motion-1",
          provinceId: "P01",
          title: "Archived rail priority",
          subject: "Old provincial rail motion",
          kind: "priority",
          sponsorIdentity: null,
          status: "rejected",
          openedTurn: 12,
          openedDate: "2028-02-01",
          closesTurn: 13,
          ballots: {},
          resolvedTurn: 13,
          resolvedDate: "2028-02-02",
          outcome: {
            quorumMet: true,
            yesWeight: 0,
            noWeight: 30,
            abstainWeight: 0,
            approved: false,
          },
        },
      },
    ]);

    const data = await readProvincialDisplayData(db, null, { provinceId: "P01" });
    const province = data.provinces.find((row) => row.provinceId === "P01")!;
    const archived = province.decidedMotions.find((motion) => motion.id === "archived-motion-1");
    expect(archived).toMatchObject({
      title: "Archived rail priority",
      status: "rejected",
      resolvedTurn: 13,
      outcome: { quorumMet: true, yesWeight: 0, noWeight: 30, abstainWeight: 0 },
    });
    const other = data.provinces.find((row) => row.provinceId !== "P01")!;
    expect(other.decidedMotions.some((motion) => motion.id === "archived-motion-1")).toBe(false);
  });
});
