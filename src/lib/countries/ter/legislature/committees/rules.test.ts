import { describe, expect, it } from "vitest";
import {
  TERENA_ASSEMBLY_COMMITTEES,
  allocateCommitteeSeats,
  committeeAssignmentScore,
  committeeForBill,
  committeeReportQuorum,
  decideCommitteeChair,
  planCommitteeMemberships,
  tallyCommitteeRecommendations,
} from "./rules";

describe("Terena Assembly committee rules", () => {
  it("defines the six initial committees with unique ids", () => {
    expect(TERENA_ASSEMBLY_COMMITTEES).toHaveLength(6);
    expect(new Set(TERENA_ASSEMBLY_COMMITTEES.map((row) => row.id)).size).toBe(6);
    expect(TERENA_ASSEMBLY_COMMITTEES.map((row) => row.name)).toEqual([
      "Finance and Budget",
      "Labour and Social Affairs",
      "Economic Affairs",
      "Justice and Constitutional Affairs",
      "Foreign Affairs and Defence",
      "Infrastructure and Environment",
    ]);
  });

  it("routes bills to the most relevant committee and leaves unknown subjects open", () => {
    expect(committeeForBill({ title: "National Appropriations Bill", category: "budget" })).toBe(
      "finance-budget"
    );
    expect(committeeForBill({ title: "Employment Standards Amendment", category: "labour" })).toBe(
      "labour-social"
    );
    expect(committeeForBill({ title: "Small Business Competition Act", category: "economy" })).toBe(
      "economic-affairs"
    );
    expect(
      committeeForBill({ title: "Constitutional Court Reform", category: "constitution" })
    ).toBe("justice-constitutional");
    expect(
      committeeForBill({ title: "Defence Procurement Authorization", category: "defence" })
    ).toBe("foreign-defence");
    expect(committeeForBill({ title: "National Rail Expansion", category: "infrastructure" })).toBe(
      "infrastructure-environment"
    );
    expect(committeeForBill({ title: "General Administration Act" })).toBeNull();
  });

  it("allocates committee seats by party with at least one seat for every represented party", () => {
    const allocation = allocateCommitteeSeats(
      [
        { party: "1", seats: 100 },
        { party: "2", seats: 80 },
        { party: "3", seats: 40 },
        { party: "4", seats: 20 },
      ],
      15
    );
    expect([...allocation.values()].reduce((sum, seats) => sum + seats, 0)).toBe(15);
    expect(allocation.get("1")).toBe(6);
    expect(allocation.get("2")).toBe(5);
    expect(allocation.get("3")).toBe(3);
    expect(allocation.get("4")).toBe(1);

    const many = allocateCommitteeSeats(
      ["1", "2", "3", "4", "5", "6", "7"].map((party) => ({ party, seats: 10 })),
      15
    );
    expect(many.size).toBe(7);
    for (const seats of many.values()) expect(seats).toBeGreaterThanOrEqual(1);
    expect([...many.values()].reduce((sum, seats) => sum + seats, 0)).toBe(15);
  });

  it("builds party-balanced membership with no duplicate member in one committee", () => {
    const members = [
      ...Array.from({ length: 60 }, (_, i) => ({ memberId: `party1-${i}`, party: "1" })),
      ...Array.from({ length: 60 }, (_, i) => ({ memberId: `party2-${i}`, party: "2" })),
    ];
    const plan = planCommitteeMemberships(members, { termCycle: 2038 });
    const served = new Set<string>();
    for (const committee of TERENA_ASSEMBLY_COMMITTEES) {
      const ids = plan[committee.id];
      expect(ids).toHaveLength(15);
      expect(new Set(ids).size).toBe(15);
      expect(ids.some((id) => id.startsWith("party1-"))).toBe(true);
      expect(ids.some((id) => id.startsWith("party2-"))).toBe(true);
      for (const id of ids) {
        expect(served.has(id)).toBe(false);
        served.add(id);
      }
    }
    const nextTerm = planCommitteeMemberships(members, { termCycle: 2042 });
    expect(nextTerm["finance-budget"]).not.toEqual(plan["finance-budget"]);
  });

  it("decides a chair by votes, then party seats, then member id", () => {
    const candidates = [
      { memberId: "player:a", party: "1" },
      { memberId: "npp:b", party: "2" },
    ];
    expect(
      decideCommitteeChair(
        [
          { voterId: "v1", candidateId: "player:a" },
          { voterId: "v2", candidateId: "player:a" },
          { voterId: "v3", candidateId: "npp:b" },
        ],
        candidates
      ).winnerMemberId
    ).toBe("player:a");
    const tied = decideCommitteeChair(
      [
        { voterId: "v1", candidateId: "player:a" },
        { voterId: "v2", candidateId: "npp:b" },
      ],
      candidates,
      { "1": 40, "2": 80 }
    );
    expect(tied.winnerMemberId).toBe("npp:b");
    expect(tied.tieBreak).toBe(true);
    expect(decideCommitteeChair([], candidates).winnerMemberId).toBeNull();
  });

  it("turns member reviews into an advisory recommendation only after quorum", () => {
    const memberIds = Array.from({ length: 15 }, (_, i) => `m${i}`);
    const quorum = committeeReportQuorum(15);
    expect(quorum).toBe(4);
    const twoPass = tallyCommitteeRecommendations(
      [
        { memberId: "m0", recommendation: "recommend_pass" },
        { memberId: "m1", recommendation: "recommend_pass" },
      ],
      memberIds
    );
    expect(twoPass.status).toBe("pending");
    expect(twoPass.recommendation).toBe("no_recommendation");
    const reported = tallyCommitteeRecommendations(
      [
        { memberId: "m0", recommendation: "recommend_amend" },
        { memberId: "m1", recommendation: "recommend_amend" },
        { memberId: "m2", recommendation: "recommend_pass" },
        { memberId: "m3", recommendation: "recommend_reject" },
        { memberId: "outsider", recommendation: "recommend_reject" },
      ],
      memberIds
    );
    expect(reported.status).toBe("reported");
    expect(reported.recommendation).toBe("recommend_amend");
    expect(reported.recorded).toBe(4);
    const tied = tallyCommitteeRecommendations(
      [
        { memberId: "m0", recommendation: "recommend_pass" },
        { memberId: "m1", recommendation: "recommend_pass" },
        { memberId: "m2", recommendation: "recommend_amend" },
        { memberId: "m3", recommendation: "recommend_amend" },
      ],
      memberIds
    );
    expect(tied.status).toBe("pending");
    expect(tied.recommendation).toBe("no_recommendation");
  });

  it("scores automatic assignments by existing load and policy interest", () => {
    const base = committeeAssignmentScore("finance-budget", { memberId: "npp:a" }, 2038);
    const loaded = committeeAssignmentScore(
      "finance-budget",
      { memberId: "npp:a", committeeCount: 1 },
      2038
    );
    expect(loaded).toBeGreaterThan(base);
    const matched = committeeAssignmentScore(
      "labour-social",
      { memberId: "npp:a", policyPriorities: ["ISS_LABOR"] },
      2038
    );
    const unmatched = committeeAssignmentScore("labour-social", { memberId: "npp:a" }, 2038);
    expect(matched).toBe(unmatched - 2000);
  });
});
