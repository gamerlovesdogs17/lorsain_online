import { describe, expect, it } from "vitest";
import geography from "../data/terena_geography.json";
import offices from "../data/terena_offices.json";
import figures from "../data/terena_starting_figures.json";
import {
  countTerenaGovernorBallots,
  terenaGovernorCandidateEligibility,
  terenaNextRegularGovernorPoll,
  terenaGovernorNpcBallotPreferences,
  terenaGovernorOfficeId,
  terenaGovernorProvinceId,
  terenaGovernorRegularTimeline,
  terenaGovernorTermFor,
  terenaGovernorVacancyCalendar,
  TERENA_GOVERNOR_POLICY,
} from "./governors";

describe("Terena governor pure rules", () => {
  it("matches the 21 canonical provinces, governor offices and founding governors", () => {
    const officesForGovernors = offices.offices.filter((office) => office.kind === "governor");
    const governors = figures.figures.filter((figure) =>
      figure.roles?.some((role) => role.type === "governor")
    );
    expect(geography.provinces).toHaveLength(21);
    expect(officesForGovernors).toHaveLength(21);
    expect(governors).toHaveLength(21);
    for (const province of geography.provinces) {
      expect(officesForGovernors.some((office) => office.province_id === province.id)).toBe(true);
      expect(
        governors.some((figure) =>
          figure.roles?.some(
            (role) => role.type === "governor" && role.jurisdiction_id === province.id
          )
        )
      ).toBe(true);
      expect(terenaGovernorOfficeId(province.id)).toBe(`OFFICE_GOVERNOR_${province.id}`);
    }
    expect(TERENA_GOVERNOR_POLICY.termYears).toBe(4);
    expect(() => terenaGovernorProvinceId("P21")).toThrow();
    expect(terenaGovernorProvinceId("fdv")).toBe("FDV");
  });

  it("schedules regular polls on the Assembly calendar and rebuilds the term", () => {
    const poll = terenaNextRegularGovernorPoll({ startingYear: 2028 });
    expect(poll).toBe("2030-05-12");
    const term = terenaGovernorTermFor(poll);
    expect(term).toEqual({
      pollDate: "2030-05-12",
      assumptionDate: "2030-06-01",
      termEnd: "2034-06-01",
      cycle: 2030,
    });
    const timeline = terenaGovernorRegularTimeline({ startingYear: 2028, pollDate: poll });
    expect(timeline.startTurn).toBeLessThan(timeline.primaryEndTurn);
    expect(timeline.primaryEndTurn).toBeLessThan(timeline.endTurn);
    expect(timeline.assumptionTurn).toBeGreaterThan(timeline.endTurn);
    expect(() => terenaGovernorTermFor("2030-05-13")).toThrow();
  });

  it("applies residency, incompatible office and cross-province candidacy gaps", () => {
    expect(
      terenaGovernorCandidateEligibility({
        provinceId: "P12",
        residentProvinceId: "P12",
        activeDuties: ["governor"],
        incumbentGovernorOf: "P12",
      })
    ).toEqual({ eligible: true, gaps: [] });
    const blocked = terenaGovernorCandidateEligibility({
      provinceId: "P12",
      residentProvinceId: "P09",
      activeDuties: ["president"],
      retired: true,
      alreadyCandidateInAnotherProvince: true,
    });
    expect(blocked.eligible).toBe(false);
    expect(blocked.gaps.length).toBeGreaterThanOrEqual(4);
    const otherProvince = terenaGovernorCandidateEligibility({
      provinceId: "P12",
      residentProvinceId: "P12",
      activeDuties: ["governor"],
      incumbentGovernorOf: "P09",
    });
    expect(otherProvince.eligible).toBe(false);
    const assembly = terenaGovernorCandidateEligibility({
      provinceId: "P12",
      residentProvinceId: "P12",
      activeDuties: ["assembly_member"],
    });
    expect(assembly.eligible).toBe(false);
  });

  it("distinguishes a by-election from a regular poll in vacancy custody", () => {
    const nearPoll = terenaGovernorVacancyCalendar({
      vacancyDate: "2030-01-15",
      termEnd: "2034-06-01",
    });
    expect(nearPoll.specialRequired).toBe(false);
    expect(nearPoll.actingGovernorIdentity).toBeNull();
    const early = terenaGovernorVacancyCalendar({
      vacancyDate: "2028-07-01",
      termEnd: "2030-06-01",
    });
    expect(early.specialRequired).toBe(true);
    expect(early.regularPoll).toBe("2030-05-12");
    expect(early.specialPollDeadline).toBe("2028-09-29");
    expect(early.winnerServes).toBe("remainder_of_term");
    expect(early.actingGovernorIdentity).toBeNull();
    expect(() =>
      terenaGovernorVacancyCalendar({ vacancyDate: "2030-06-30", termEnd: "2030-06-01" })
    ).toThrow();
  });

  it("counts ranked ballots with instant-runoff transfers and refuses unresolved ties", () => {
    const majority = countTerenaGovernorBallots({
      candidateIds: ["a", "b"],
      ballots: [
        { voterIdentity: "v1", rankings: ["a", "b"] },
        { voterIdentity: "v2", rankings: ["a", "b"] },
        { voterIdentity: "v3", rankings: ["b", "a"] },
      ],
    });
    expect(majority.resolved).toBe(true);
    expect(majority.winnerIdentity).toBe("a");
    expect(majority.rounds).toHaveLength(1);

    const transfer = countTerenaGovernorBallots({
      candidateIds: ["a", "b", "c"],
      ballots: [
        { voterIdentity: "v1", rankings: ["a", "b"] },
        { voterIdentity: "v2", rankings: ["a", "b"] },
        { voterIdentity: "v3", rankings: ["a", "b"] },
        { voterIdentity: "v4", rankings: ["a", "b"] },
        { voterIdentity: "v5", rankings: ["b", "c"] },
        { voterIdentity: "v6", rankings: ["b", "c"] },
        { voterIdentity: "v7", rankings: ["b", "c"] },
        { voterIdentity: "v8", rankings: ["c", "b"] },
        { voterIdentity: "v9", rankings: ["c", "b"] },
      ],
    });
    expect(transfer.resolved).toBe(true);
    expect(transfer.winnerIdentity).toBe("b");
    expect(transfer.rounds.map((round) => round.round)).toEqual([1, 2]);
    expect(transfer.rounds[0]!.eliminated).toEqual(["c"]);

    const tie = countTerenaGovernorBallots({
      candidateIds: ["a", "b", "c"],
      ballots: [
        { voterIdentity: "v1", rankings: ["a", "b"] },
        { voterIdentity: "v2", rankings: ["a", "b"] },
        { voterIdentity: "v3", rankings: ["b", "a"] },
        { voterIdentity: "v4", rankings: ["b", "a"] },
        { voterIdentity: "v5", rankings: ["c"] },
      ],
    });
    expect(tie.resolved).toBe(false);
    expect(tie.reason).toBe("tie");
    expect(tie.tieCandidateIds.sort()).toEqual(["a", "b"]);

    expect(countTerenaGovernorBallots({ candidateIds: ["a"], ballots: [] }).reason).toBe(
      "no_ballots"
    );
    expect(() =>
      countTerenaGovernorBallots({
        candidateIds: ["a"],
        ballots: [{ voterIdentity: "v1", rankings: ["a", "a"] }],
      })
    ).toThrow();
    expect(() =>
      countTerenaGovernorBallots({
        candidateIds: ["a"],
        ballots: [{ voterIdentity: "v1", rankings: ["z"] }],
      })
    ).toThrow();
  });

  it("orders NPC governor ballots by party then support and identifier", () => {
    expect(
      terenaGovernorNpcBallotPreferences({
        voterParty: "2",
        candidates: [
          { id: "c1", party: "1", support: 60 },
          { id: "c2", party: "2", support: 40 },
          { id: "c3", party: "1", support: 70 },
          { id: "c4", party: "2", support: 50 },
        ],
      })
    ).toEqual(["c4", "c2", "c3", "c1"]);
  });
});
