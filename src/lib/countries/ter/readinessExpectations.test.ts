import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import { TER_CABINET_POSITIONS } from "./cabinet/positions";
import { TER_READINESS_CHECKS } from "@/lib/admin/terenaReadinessChecks";
import { getReadinessExpectations } from "@/lib/constants/readinessExpectations";
import {
  assessCountryReadiness,
  readinessBlockersForScope,
} from "@/lib/world/countryReadinessContract";

function fixture(rows: Record<string, object[]>, state: object | null = { currentTurn: 13 }) {
  const filters: Array<{ name: string; filter: unknown }> = [];
  const db = {
    collection: (name: string) => ({
      find: (filter: unknown) => {
        filters.push({ name, filter });
        return { toArray: async () => rows[name] ?? [] };
      },
      findOne: vi.fn().mockResolvedValue(state),
    }),
  } as unknown as Db;
  return { db, filters };
}

describe("Terena readiness diagnostics", () => {
  it("registers actual region and mandate units without opening player admission", () => {
    const expectations = getReadinessExpectations("TER", "2028-default")!;
    expect(expectations.regionCount).toBe(21);
    expect(expectations.partyMin).toBe(6);
    expect(expectations.statePartyOrgMin).toBe(126);
    expect(expectations.seatMin).toBe(421);
    expect(expectations.stateMetricsFilter).toMatchObject({
      countryId: "TER",
      _id: { $in: expect.arrayContaining(["FDV", "P01"]) },
    });
    const report = assessCountryReadiness("TER", "2028-default");
    const blockers = readinessBlockersForScope(report, "player");
    expect(blockers.some((row) => row.capabilityId === "adminDiagnostics")).toBe(false);
    expect(blockers.some((row) => row.capabilityId === "fullAutonomousTier")).toBe(true);
  });

  it("requires each canonical minister, rather than twelve arbitrary rows", async () => {
    const ministers = TER_CABINET_POSITIONS.map((position) => ({
      positionId: position.id,
      nppId: "holder",
    }));
    const check = TER_READINESS_CHECKS[0]!;
    expect((await check(fixture({ cabinetMembers: ministers }).db)).status).toBe("ok");
    ministers[0] = { ...ministers[1]! };
    expect((await check(fixture({ cabinetMembers: ministers }).db)).status).toBe("missing");
  });

  it("does not count Speaker twice or accept a vacant presidency", async () => {
    const officials = [
      { officeType: "terAssembly", seatsHeld: 420, nppId: "assembly" },
      { officeType: "speaker", seatsHeld: 0, nppId: "assembly" },
      { officeType: "president", nppId: "president" },
    ];
    const check = TER_READINESS_CHECKS[1]!;
    expect(await check(fixture({ electedOfficials: officials }).db)).toMatchObject({
      status: "ok",
      count: 420,
    });
    officials.pop();
    expect((await check(fixture({ electedOfficials: officials }).db)).status).toBe("missing");
  });

  it("exposes a due funded-but-unsettled claim and its cash shortfall", async () => {
    const check = TER_READINESS_CHECKS[2]!;
    const { db, filters } = fixture({
      bonds: [
        { sovereignMaturityClaim: { amountLocal: 23_625_000_000, escrowLocal: 1_229_207_000 } },
      ],
    });
    expect(await check(db)).toMatchObject({
      status: "warning",
      count: 1,
      detail: expect.stringContaining("22395793000 TRN"),
    });
    expect(filters).toEqual([
      {
        name: "bonds",
        filter: {
          countryId: "TER",
          issuerType: "sovereign",
          matured: { $ne: true },
          defaulted: { $ne: true },
          maturityTurn: { $lte: 13 },
        },
      },
    ]);
    expect(
      (
        await check(
          fixture({ bonds: [{ sovereignMaturityClaim: { amountLocal: 100, escrowLocal: 100 } }] })
            .db
        )
      ).status
    ).toBe("warning");
    expect((await check(fixture({}).db)).status).toBe("ok");
    expect((await check(fixture({}, null).db)).status).toBe("missing");
  });
});
