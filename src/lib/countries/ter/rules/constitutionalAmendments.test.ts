import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import {
  emptyTerenaConstitutionalState,
  findTerenaAmendmentAlternative,
  terenaAmendmentCatalogue,
  terenaApplyAssemblyAmendmentBallot,
  terenaApplyProvincialRatification,
  terenaCastAssemblyAmendmentBallot,
  terenaConstitutionalOrder,
  terenaProposeConstitutionalAmendment,
  TERENA_PROVINCE_IDS,
} from "./constitutionalAmendments";
import {
  castTerenaConstitutionalAssemblyVote,
  getTerenaConstitutionalReadModel,
  proposeTerenaConstitutionalAmendment,
  resolveTerenaConstitutionalAssemblyBallot,
} from "../constitutionalAmendments";

const proposalId = "proposal-000001";

describe("Terena amendment catalogue", () => {
  it("preserves all 21 subjects and 79 alternatives with honest enforcement gates", () => {
    const subjects = terenaAmendmentCatalogue();
    expect(subjects).toHaveLength(21);
    expect(subjects.flatMap((row) => row.alternatives)).toHaveLength(79);
    expect(new Set(subjects.map((row) => row.id)).size).toBe(21);
    expect(
      new Set(subjects.flatMap((row) => row.alternatives.map((a) => `${row.id}:${a.id}`))).size
    ).toBe(79);
    const selectable = subjects.flatMap((row) =>
      row.alternatives.filter((a) => a.selectable).map((a) => `${row.id}:${a.id}`)
    );
    expect(selectable).toHaveLength(26);
    expect(selectable.sort()).toEqual(
      [
        "art12_amendment_process:three_fifths_plus_11_provinces",
        "art12_amendment_process:three_quarters_only",
        "art12_unamendable_core:hard_entrenchment",
        "art12_unamendable_core:heightened_threshold_core",
        "art2_citizenship_guard:duty_conditioned_citizenship",
        "art2_civil_liberties:broad_democratic_liberties",
        "art2_civil_liberties:restricted_political_expression",
        "art2_civil_liberties:security_qualified_liberties",
        "art2_press_freedom:licensed_press",
        "art2_press_freedom:state_media_priority",
        "art3_presidential_term_limit:no_term_limit",
        "art3_presidential_term_limit:single_term_limit",
        "art3_presidential_term_limit:three_term_limit",
        "art4_assembly_term:five_year_assembly",
        "art4_assembly_term:six_year_assembly",
        "art4_assembly_term:three_year_assembly",
        "art5_veto_override:fifty_five_override",
        "art5_veto_override:three_fifths_override",
        "art5_veto_override:three_quarters_override",
        "art8_court_term:fifteen_year_court",
        "art8_court_term:nine_year_court",
        "art8_court_term:six_year_court",
        "art8_judicial_review:deferential_review",
        "art8_judicial_review:legislative_finality",
        "art8_judicial_review:strong_review",
        "art9_provincial_competence:enumerated_provincial",
      ].sort()
    );
    const unavailable = subjects.flatMap((row) =>
      row.alternatives.filter((a) => !a.isFounding && !a.selectable)
    );
    expect(unavailable).toHaveLength(32);
    for (const subject of subjects) {
      for (const alt of subject.alternatives) {
        if (alt.id === subject.foundingAlternativeId) {
          expect(alt.isFounding).toBe(true);
          expect(alt.selectable).toBe(false);
          expect(alt.enforcement).toBe("founding_baseline");
        } else if (alt.selectable) {
          expect(
            alt.enforcement === "fully_operative" || alt.enforcement === "partially_operative"
          ).toBe(true);
          if (alt.enforcement === "partially_operative") expect(alt.enforcementNote).toBeTruthy();
        } else {
          expect(alt.enforcement).toBe("unavailable");
          expect(alt.unavailableReason).toBeTruthy();
        }
      }
    }
    const partial = subjects.flatMap((row) =>
      row.alternatives
        .filter((alt) => alt.enforcement === "partially_operative")
        .map((alt) => `${row.id}:${alt.id}`)
    );
    expect(partial.sort()).toEqual(
      [
        "art2_civil_liberties:restricted_political_expression",
        "art2_civil_liberties:security_qualified_liberties",
        "art2_press_freedom:licensed_press",
        "art9_provincial_competence:enumerated_provincial",
      ].sort()
    );
    expect(TERENA_PROVINCE_IDS).toHaveLength(21);
  });

  it("refuses unsupported alternatives and founding text as amendments", () => {
    const refused = findTerenaAmendmentAlternative(
      "art12_amendment_process",
      "simple_plus_referendum"
    );
    expect(refused?.selectable).toBe(false);
    expect(
      terenaProposeConstitutionalAmendment(emptyTerenaConstitutionalState(), {
        proposalId,
        sponsorKey: "character:one",
        subjectId: "art12_amendment_process",
        alternativeId: "simple_plus_referendum",
        turn: 1,
      }).ok
    ).toBe(false);
    expect(
      terenaProposeConstitutionalAmendment(emptyTerenaConstitutionalState(), {
        proposalId,
        sponsorKey: "character:one",
        subjectId: "art12_amendment_process",
        alternativeId: "two_thirds_plus_13_provinces",
        turn: 1,
      }).ok
    ).toBe(false);
  });

  it("ratifies only after an Assembly supermajority and provincial consent, without presidential assent", () => {
    const proposed = terenaProposeConstitutionalAmendment(emptyTerenaConstitutionalState(), {
      proposalId,
      sponsorKey: "character:one",
      subjectId: "art12_amendment_process",
      alternativeId: "three_fifths_plus_11_provinces",
      turn: 10,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    expect(proposed.proposal.assemblySeatsRequired).toBe(280);
    expect(proposed.proposal.provincesRequired).toBe(13);
    expect(proposed.proposal.assemblyClosesTurn).toBe(11);

    const oneBallot = terenaCastAssemblyAmendmentBallot(proposed.state, {
      proposalId,
      voterKey: "npp:one",
      vote: "for",
      seats: 279,
      turn: 10,
    });
    expect(oneBallot.ok).toBe(true);
    if (!oneBallot.ok) return;
    const failed = terenaApplyAssemblyAmendmentBallot(oneBallot.state, {
      proposalId,
      forSeats: 279,
      againstSeats: 0,
      turn: 11,
      date: "2028-03-01",
    });
    expect(failed.ok && failed.proposal.status).toBe("failed");

    const enough = terenaCastAssemblyAmendmentBallot(proposed.state, {
      proposalId,
      voterKey: "npp:one",
      vote: "for",
      seats: 280,
      turn: 10,
    });
    expect(enough.ok).toBe(true);
    if (!enough.ok) return;
    const pending = terenaApplyAssemblyAmendmentBallot(enough.state, {
      proposalId,
      forSeats: 280,
      againstSeats: 0,
      turn: 11,
      date: "2028-03-01",
    });
    expect(pending.ok && pending.proposal.status).toBe("pending_provincial");
    if (!pending.ok) return;
    expect(terenaConstitutionalOrder(pending.state).amendmentProcess).toBe(
      "assembly_two_thirds_plus_13_provinces"
    );

    let state = pending.state;
    let last: ReturnType<typeof terenaApplyProvincialRatification> | null = null;
    for (let i = 0; i < 12; i += 1) {
      last = terenaApplyProvincialRatification(state, {
        proposalId,
        provinceId: TERENA_PROVINCE_IDS[i]!,
        approve: true,
        turn: 12,
        date: "2028-03-02",
      });
      expect(last.ok).toBe(true);
      if (!last.ok) return;
      state = last.state;
    }
    expect(last?.ok && last.ratified).toBe(false);
    const ratified = terenaApplyProvincialRatification(state, {
      proposalId,
      provinceId: TERENA_PROVINCE_IDS[12]!,
      approve: true,
      turn: 12,
      date: "2028-03-02",
    });
    expect(ratified.ok && ratified.ratified).toBe(true);
    if (!ratified.ok) return;
    const order = terenaConstitutionalOrder(ratified.state);
    expect(order.amendmentProcess).toBe("assembly_three_fifths_plus_11_provinces");
    expect(order.lastAmendedDate).toBe("2028-03-02");
    expect(order.clauseTexts.ART_XII_S1_C1).toContain("three-fifths");
    expect(ratified.state.ratified[0]?.priorClauseText).toContain("two thirds");

    const next = terenaProposeConstitutionalAmendment(ratified.state, {
      proposalId: "proposal-000002",
      sponsorKey: "character:one",
      subjectId: "art12_amendment_process",
      alternativeId: "three_quarters_only",
      turn: 13,
    });
    expect(next.ok && next.proposal.assemblySeatsRequired).toBe(252);
    expect(next.ok && next.proposal.provincesRequired).toBe(11);
  });

  it("fails when enough provinces reject ratification", () => {
    const proposed = terenaProposeConstitutionalAmendment(emptyTerenaConstitutionalState(), {
      proposalId,
      sponsorKey: "character:one",
      subjectId: "art12_amendment_process",
      alternativeId: "three_fifths_plus_11_provinces",
      turn: 10,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    const pending = terenaApplyAssemblyAmendmentBallot(proposed.state, {
      proposalId,
      forSeats: 280,
      againstSeats: 0,
      turn: 11,
      date: "2028-03-01",
    });
    expect(pending.ok).toBe(true);
    if (!pending.ok) return;
    let state = pending.state;
    let last: ReturnType<typeof terenaApplyProvincialRatification> | null = null;
    for (let i = 0; i < 11; i += 1) {
      last = terenaApplyProvincialRatification(state, {
        proposalId,
        provinceId: TERENA_PROVINCE_IDS[i]!,
        approve: false,
        turn: 12,
        date: "2028-03-02",
      });
      if (!last.ok) return;
      state = last.state;
    }
    expect(last?.ok && last.proposal.status).toBe("failed");
    expect(terenaConstitutionalOrder(state).amendmentProcess).toBe(
      "assembly_two_thirds_plus_13_provinces"
    );
  });
});

describe("Terena native amendment host", () => {
  function fixture() {
    const { db, memory } = createTransactionalMemoryDb();
    Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-alpha" });
    (db.client as unknown as { options: { hosts: Array<{ host: string }> } }).options = {
      hosts: [{ host: "127.0.0.1" }],
    };
    const characterId = new ObjectId();
    const nppId = new ObjectId();
    memory.seed("countryGameStates", [
      {
        _id: "TER",
        currentTurn: 10,
        currentYear: 2028,
        cycleStartTurn: 1,
      },
    ]);
    memory.seed("electedOfficials", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "terAssembly",
        characterId,
        party: "2",
        seatsHeld: 1,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "terAssembly",
        nppId,
        party: "1",
        seatsHeld: 280,
      },
    ]);
    return { db, memory, characterId, nppId };
  }

  it("persists proposals and ballots, enforces the window, and stores the failed outcome", async () => {
    const { db, characterId } = fixture();
    const characterKey = `character:${characterId}`;
    const proposed = await proposeTerenaConstitutionalAmendment(db as never, {
      sponsorKey: characterKey,
      subjectId: "art12_amendment_process",
      alternativeId: "three_fifths_plus_11_provinces",
      turn: 10,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    expect(
      (
        await castTerenaConstitutionalAssemblyVote(db as never, {
          proposalId: proposed.proposal.id,
          voterKey: characterKey,
          vote: "for",
          turn: 10,
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await resolveTerenaConstitutionalAssemblyBallot(db as never, {
          proposalId: proposed.proposal.id,
          turn: 10,
          date: "2028-02-01",
        })
      ).ok
    ).toBe(false);
    const resolved = await resolveTerenaConstitutionalAssemblyBallot(db as never, {
      proposalId: proposed.proposal.id,
      turn: 11,
      date: "2028-03-01",
    });
    expect(resolved.ok && resolved.proposal.status).toBe("failed");
    const model = await getTerenaConstitutionalReadModel(db as never);
    expect(model.state.proposals).toHaveLength(1);
    expect(model.state.proposals[0]?.status).toBe("failed");
    expect(model.subjects).toHaveLength(21);
  });

  it("ratifies through native provincial assemblies instead of an administrative actor", async () => {
    const { db, memory, nppId } = fixture();
    const { TERENA_PROVINCE_IDS } = await import("./constitutionalAmendments");
    const delegates = TERENA_PROVINCE_IDS.map(() => new ObjectId());
    memory.seed(
      "npps",
      TERENA_PROVINCE_IDS.map((provinceId, i) => ({
        _id: delegates[i]!,
        countryId: "TER",
        party: "1",
        homeState: provinceId,
        retiredAt: null,
      }))
    );
    memory.seed(
      "statePartyOrg",
      TERENA_PROVINCE_IDS.map((provinceId, i) => ({
        _id: `TER:${provinceId}:1`,
        countryId: "TER",
        stateId: provinceId,
        partyId: "1",
        organizationUnits: 10,
        chairId: delegates[i],
      }))
    );
    const sponsor = `npp:${nppId}`;
    const proposed = await proposeTerenaConstitutionalAmendment(db as never, {
      sponsorKey: sponsor,
      subjectId: "art12_amendment_process",
      alternativeId: "three_fifths_plus_11_provinces",
      turn: 10,
    });
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    await castTerenaConstitutionalAssemblyVote(db as never, {
      proposalId: proposed.proposal.id,
      voterKey: sponsor,
      vote: "for",
      turn: 10,
    });
    const resolved = await resolveTerenaConstitutionalAssemblyBallot(db as never, {
      proposalId: proposed.proposal.id,
      turn: 11,
      date: "2028-03-01",
    });
    expect(resolved.ok && resolved.proposal.status).toBe("pending_provincial");
    const { resolveTerenaProvincialRatification } = await import("../provincialAssemblies");
    const ratified = await resolveTerenaProvincialRatification(db as never, {
      proposalId: proposed.proposal.id,
      turn: 12,
      date: "2028-03-02",
    });
    expect(ratified.ok && ratified.ratified).toBe(true);
    if (!ratified.ok) return;
    expect(ratified.outcomes.filter((row) => row.approved).length).toBeGreaterThanOrEqual(13);
    expect(ratified.proposal.status).toBe("ratified");
    expect(ratified.proposal.provincialBallots).toBeDefined();
  });
});
