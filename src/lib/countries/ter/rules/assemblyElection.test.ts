import { describe, expect, it } from "vitest";
import {
  mustUseTerenaAssemblyLifecycle,
  terenaAssemblyCandidateEligibility,
  terenaAssemblyDistrictCount,
  terenaAssemblyElectionKind,
  terenaAssemblyPrimaryAdvanceLimit,
  terenaAssemblySpecialRemainderTerm,
} from "./assemblyElection";
import { nativeAssemblyPrimaryAdvanceLimit } from "@/lib/elections/resolution/assemblyPrimaryProgression";
import { terenaAssemblyTermFor, terenaAssemblyVacancyCalendar } from "./assemblyLifecycle";
import {
  terenaJusticeConfirmationSeats,
  terenaJusticeNomineeGaps,
  terenaJusticeReviewOutcome,
  terenaJusticeTermEnd,
  terenaJusticeTermExpired,
} from "./judiciary";
import {
  buildTerenaProvincialAssemblies,
  terenaProvincialMotionAdmissible,
  terenaProvincialMotionOutcome,
  terenaProvincialPresidingOfficer,
} from "./provincialAssemblies";

describe("Terena Assembly election rules", () => {
  it("counts a multi-member STV district without dropping seats", () => {
    const ids = Array.from({ length: 9 }, (_, i) => `candidate-${i + 1}`);
    const ballots = ids.map((id) => ({ preferences: [id], weight: 100 }));
    const result = terenaAssemblyDistrictCount({
      candidateIds: ids,
      seatCount: 9,
      rankedBallots: ballots,
      firstPreferences: Object.fromEntries(ids.map((id) => [id, 100])),
    });
    expect(result.winners).toHaveLength(9);
    expect(result.vacancies).toBe(0);
    expect(new Set(result.winners).size).toBe(9);
  });

  it("advances every filed Terena Assembly candidate past the primary into PR-STV", () => {
    expect(
      terenaAssemblyPrimaryAdvanceLimit(
        { countryId: "TER", electionType: "terAssembly" },
        13
      )
    ).toBe(13);
    expect(
      terenaAssemblyPrimaryAdvanceLimit(
        { countryId: "TER", electionType: "special_terAssembly" },
        4
      )
    ).toBe(4);
    expect(
      terenaAssemblyPrimaryAdvanceLimit(
        { countryId: "TER", electionType: "president" },
        4
      )
    ).toBeNull();
    expect(
      terenaAssemblyPrimaryAdvanceLimit(
        { countryId: "US", electionType: "house" },
        4
      )
    ).toBeNull();
  });

  it("feeds the Terena Assembly limit into the shared primary resolution helper", () => {
    const election = {
      countryId: "TER",
      electionType: "terAssembly",
    } as Parameters<typeof nativeAssemblyPrimaryAdvanceLimit>[0];
    expect(nativeAssemblyPrimaryAdvanceLimit(election, 13)).toBe(13);
  });

  it("handles fewer candidates than seats as remaining vacancies", () => {
    const result = terenaAssemblyDistrictCount({
      candidateIds: ["a", "b"],
      seatCount: 4,
      rankedBallots: [
        { preferences: ["a", "b"], weight: 60 },
        { preferences: ["b", "a"], weight: 40 },
      ],
      firstPreferences: { a: 60, b: 40 },
    });
    expect(result.winners).toHaveLength(2);
    expect(result.vacancies).toBe(2);
  });

  it("blocks incompatible offices and a move to another constituency", () => {
    expect(
      terenaAssemblyCandidateEligibility({
        activeDuties: ["president"],
        targetConstituencyId: "C001",
      }).eligible
    ).toBe(false);
    expect(
      terenaAssemblyCandidateEligibility({
        activeDuties: ["speaker", "terAssembly"],
        heldConstituencyId: "C001",
        targetConstituencyId: "C001",
      }).eligible
    ).toBe(true);
    expect(
      terenaAssemblyCandidateEligibility({
        activeDuties: ["terAssembly"],
        heldConstituencyId: "C001",
        targetConstituencyId: "C002",
      }).eligible
    ).toBe(false);
    expect(
      terenaAssemblyCandidateEligibility({
        activeDuties: ["terAssembly"],
        heldConstituencyId: "C001",
        targetConstituencyId: "C001",
        electionKind: "special",
      }).eligible
    ).toBe(false);
  });

  it("applies an amended term length to future regular terms and vacancy calendars", () => {
    expect(terenaAssemblyTermFor("2029-05-13", { termYears: 3 })).toMatchObject({
      assumptionDate: "2029-06-01",
      termEnd: "2032-06-01",
    });
    expect(
      terenaAssemblyVacancyCalendar({
        vacancyDate: "2028-01-10",
        termEnd: "2032-06-01",
        termYears: 3,
      })
    ).toMatchObject({ specialRequired: true, calendarResets: false });
  });

  it("keeps special remainder terms tied to the sitting term end", () => {
    expect(
      terenaAssemblySpecialRemainderTerm({
        termEnd: "2030-06-01",
        assumptionDate: "2029-02-01",
        cycle: 2029,
      })
    ).toEqual({
      pollDate: "2029-02-01",
      assumptionDate: "2029-02-01",
      termEnd: "2030-06-01",
      cycle: 2029,
    });
    expect(terenaAssemblyElectionKind("special_terAssembly")).toBe("special");
    expect(mustUseTerenaAssemblyLifecycle({ countryId: "TER", electionType: "terAssembly" })).toBe(
      true
    );
    expect(mustUseTerenaAssemblyLifecycle({ countryId: "US", electionType: "terAssembly" })).toBe(
      false
    );
  });
});

describe("Terena provincial institution rules", () => {
  const assembly = buildTerenaProvincialAssemblies({
    provinceIds: ["P01", "P02"],
    organizations: [
      { _id: "TER:P01:1", stateId: "P01", partyId: "1", organizationUnits: 30 },
      { _id: "TER:P01:2", stateId: "P01", partyId: "2", organizationUnits: 20 },
      { _id: "TER:P02:1", stateId: "P02", partyId: "1", organizationUnits: 25 },
    ],
    npps: [
      { id: "000000000000000000000001", party: "1", homeState: "P01" },
      { id: "000000000000000000000002", party: "2", homeState: "P01" },
      { id: "000000000000000000000003", party: "1", homeState: "P02" },
    ],
  })[0]!;

  it("identifies an actual senior delegate when no elected presiding officer is recorded", () => {
    const officer = terenaProvincialPresidingOfficer(assembly);
    expect(officer).toMatchObject({
      identity: "npp:000000000000000000000001",
      partyId: "1",
      basis: "senior_delegate",
    });
  });

  it("admits only sponsored motions and requires a seated leadership candidate", () => {
    expect(
      terenaProvincialMotionAdmissible({
        assembly,
        kind: "priority",
        sponsorIdentity: "npp:000000000000000000000001",
      }).admissible
    ).toBe(true);
    expect(
      terenaProvincialMotionAdmissible({
        assembly,
        kind: "priority",
        sponsorIdentity: "npp:missing",
      }).admissible
    ).toBe(false);
    expect(
      terenaProvincialMotionAdmissible({
        assembly,
        kind: "leadership",
        sponsorIdentity: "npp:000000000000000000000001",
        candidateIdentity: "npp:missing",
      }).admissible
    ).toBe(false);
  });

  it("decides a motion by weighted delegate quorum", () => {
    const ballots = assembly.delegates
      .filter((row) => row.identity)
      .map((delegate) => ({
        provinceId: "P01",
        organizationId: delegate.organizationId,
        identity: delegate.identity!,
        partyId: delegate.partyId,
        weight: delegate.weight,
        vote: (delegate.partyId === "1" ? "for" : "against") as "for" | "against",
        castTurn: 5,
      }));
    expect(terenaProvincialMotionOutcome(assembly, ballots, "P01")).toMatchObject({
      quorumMet: true,
      yesWeight: 30,
      noWeight: 20,
      approved: true,
    });
  });
});

describe("Terena Constitutional Court rules", () => {
  it("requires three fifths of the Assembly and a nonpartisan eligible nominee", () => {
    expect(terenaJusticeConfirmationSeats(420)).toBe(252);
    expect(
      terenaJusticeNomineeGaps({
        party: "independent",
        activeOffices: [],
        cabinetPositionIds: [],
      }).eligible
    ).toBe(true);
    expect(terenaJusticeNomineeGaps({ party: "1" }).eligible).toBe(false);
    expect(
      terenaJusticeNomineeGaps({ party: "independent", activeOffices: ["terAssembly"] }).eligible
    ).toBe(false);
    expect(terenaJusticeTermEnd("2029-01-20", 9)).toBe("2038-01-20");
    expect(terenaJusticeTermExpired({ termEnds: "2029-06-01", civilDate: "2029-06-01" })).toBe(
      true
    );
  });

  it("applies each judicial review mode mechanically", () => {
    const votes = [
      { justiceIdentity: "j1", vote: "strike" as const },
      { justiceIdentity: "j2", vote: "strike" as const },
      { justiceIdentity: "j3", vote: "strike" as const },
      { justiceIdentity: "j4", vote: "uphold" as const },
      { justiceIdentity: "j5", vote: "uphold" as const },
    ];
    const strong = terenaJusticeReviewOutcome({
      mode: "strong_review",
      seatedJustices: 9,
      votes,
      ground: "proportionality",
      kind: "constitutional_review",
    });
    expect(strong).toMatchObject({
      decision: "strike",
      binding: true,
      invalidatesChallengedAct: true,
      assemblyCanDisregard: false,
    });
    const deferential = terenaJusticeReviewOutcome({
      mode: "deferential_review",
      seatedJustices: 9,
      votes,
      ground: "proportionality",
      kind: "constitutional_review",
    });
    expect(deferential).toMatchObject({ decision: "uphold", invalidatesChallengedAct: false });
    const finality = terenaJusticeReviewOutcome({
      mode: "legislative_finality",
      seatedJustices: 9,
      votes,
      ground: "manifest",
      kind: "constitutional_review",
    });
    expect(finality).toMatchObject({
      decision: "advisory_strike",
      binding: false,
      invalidatesChallengedAct: false,
      assemblyCanDisregard: true,
    });
    const noQuorum = terenaJusticeReviewOutcome({
      mode: "standard_review",
      seatedJustices: 9,
      votes: votes.slice(0, 4),
      ground: "manifest",
      kind: "constitutional_review",
    });
    expect(noQuorum.decision).toBe("no_ruling");
  });
});
