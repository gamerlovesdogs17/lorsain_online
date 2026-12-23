import { describe, expect, it } from "vitest";
import {
  orderTerenaCanonicalFigures,
  orderTerenaCurrentPresidentialCandidates,
  rankTerenaNominationPreferences,
  selectTerenaNpcNominationVoters,
  selectTerenaProvincialAuthorities,
  terenaAutomaticNominationFeasible,
  terenaCaucusEndorsementThreshold,
  terenaProvincialEndorsementMinimum,
} from "./automaticNomination";

const figures = [
  { id: "NPC003", party_id: "PARTY_LAB", presidential_status: "possible" },
  { id: "NPC001", party_id: "PARTY_LAB", presidential_status: "frontrunner" },
  { id: "NPC002", party_id: "PARTY_LAB", presidential_status: "likely" },
  { id: "NPC010", party_id: "PARTY_NU", presidential_status: "frontrunner" },
];

describe("automatic nominated contest rules", () => {
  it("orders approved figures by canonical presidential status and id", () => {
    expect(orderTerenaCanonicalFigures(figures, "PARTY_LAB").map((row) => row.id)).toEqual([
      "NPC001",
      "NPC002",
      "NPC003",
    ]);
  });

  it("derives the National Union caucus threshold from the canonical rule pack", () => {
    expect(terenaCaucusEndorsementThreshold(110)).toBe(17);
    expect(terenaCaucusEndorsementThreshold(1)).toBe(1);
    expect(() => terenaCaucusEndorsementThreshold(0)).toThrow();
  });

  it("rejects Regional League and People's Movement contests without actual provincial officers", () => {
    const npp = `npp:${"a".repeat(24)}`;
    const members = [npp, `npp:${"b".repeat(24)}`];
    expect(
      terenaAutomaticNominationFeasible({
        canonicalPartyId: "PARTY_RL",
        activeMemberIdentities: members,
        provincialAuthorities: [],
      })
    ).toBe(false);
    expect(
      terenaAutomaticNominationFeasible({
        canonicalPartyId: "PARTY_PM",
        activeMemberIdentities: members,
        provincialAuthorities: [{ provinceId: "P01", identity: npp }],
      })
    ).toBe(false);
    expect(terenaProvincialEndorsementMinimum()).toBe(4);
  });

  it("accepts provincial parties only with enough distinct member authorities", () => {
    const members = Array.from({ length: 5 }, (_, i) => `npp:${String(i).padStart(24, "0")}`);
    const authorities = members.slice(0, 4).map((identity, i) => ({
      identity,
      provinceId: `P0${i + 1}`,
    }));
    expect(
      terenaAutomaticNominationFeasible({
        canonicalPartyId: "PARTY_RL",
        activeMemberIdentities: members,
        provincialAuthorities: authorities,
      })
    ).toBe(true);
    expect(
      terenaAutomaticNominationFeasible({
        canonicalPartyId: "PARTY_PM",
        activeMemberIdentities: members,
        provincialAuthorities: authorities,
      })
    ).toBe(true);
    expect(
      terenaAutomaticNominationFeasible({
        canonicalPartyId: "PARTY_PM",
        activeMemberIdentities: members,
        provincialAuthorities: authorities,
        candidateIdentity: members[0],
      })
    ).toBe(false);
  });

  it("selects chair first and falls back to an eligible vice chair per province", () => {
    const chair = `npp:${"1".repeat(24)}`;
    const vice = `npp:${"2".repeat(24)}`;
    const outsider = `npp:${"3".repeat(24)}`;
    const selected = selectTerenaProvincialAuthorities({
      organizations: [
        { provinceId: "P02", chairIdentity: null, viceChairIdentity: vice },
        { provinceId: "P01", chairIdentity: outsider, viceChairIdentity: vice },
        { provinceId: "P03", chairIdentity: chair, viceChairIdentity: vice },
        { provinceId: "P99", chairIdentity: chair, viceChairIdentity: null },
      ],
      eligibleMemberIdentities: [chair, vice],
      provinceIds: ["P01", "P02", "P03"],
    });
    expect(selected).toEqual([
      { provinceId: "P01", identity: vice },
      { provinceId: "P02", identity: vice },
      { provinceId: "P03", identity: chair },
    ]);
  });

  it("selects a bounded deterministic actual roll sample with delegates first", () => {
    const voters = Array.from({ length: 20 }, (_, i) => ({
      identity: `npp:${String(i).padStart(24, "0")}`,
      provinceId: "P01",
      memberWeight: 0.1,
      unionWeight: i < 4 ? 0.05 : 0,
      weight: 0.1,
      exactWeight: { numerator: "1", denominator: "10" },
    }));
    const selected = selectTerenaNpcNominationVoters(voters, 8);
    expect(selected).toHaveLength(8);
    expect(new Set(selected.map((row) => row.identity)).size).toBe(8);
    expect(selected.filter((row) => (row.unionWeight ?? 0) > 0)).toHaveLength(4);
    expect(selectTerenaNpcNominationVoters(voters, 8).map((row) => row.identity)).toEqual(
      selected.map((row) => row.identity)
    );
  });

  it("never samples human-controlled characters for autonomous NPP ballots", () => {
    const id = (prefix: string, n: number) => `${prefix}:${String(n).padStart(24, "0")}`;
    const voters = [
      {
        identity: id("player", 1),
        provinceId: "P01",
        memberWeight: 1,
        unionWeight: 1,
        weight: 1,
        exactWeight: { numerator: "1", denominator: "1" },
      },
      {
        identity: id("npp", 2),
        provinceId: "P01",
        memberWeight: 1,
        unionWeight: 0,
        weight: 1,
        exactWeight: { numerator: "1", denominator: "1" },
      },
    ];
    expect(selectTerenaNpcNominationVoters(voters, 8).map((row) => row.identity)).toEqual([
      id("npp", 2),
    ]);
  });

  it("orders native presidential candidates by service, standing and stable identity", () => {
    const ordered = orderTerenaCurrentPresidentialCandidates([
      { identity: "npp:01", hasPublicService: false, favorability: 90 },
      { identity: "npp:02", hasPublicService: true, favorability: 40, sequentialId: 9 },
      { identity: "npp:03", hasPublicService: true, favorability: 60, sequentialId: 8 },
      { identity: "npp:04", hasPublicService: true, favorability: 60, sequentialId: 4 },
    ]);
    expect(ordered.map((row) => row.identity)).toEqual(["npp:04", "npp:03", "npp:02", "npp:01"]);
  });

  it("ranks nominees by voter policy proximity before standing", () => {
    const preferences = rankTerenaNominationPreferences({
      voter: { identity: "npp:voter", economic: 0, social: 0 },
      candidates: [
        { identity: "npp:far", economic: 10, social: 10, favorability: 99 },
        { identity: "npp:near", economic: 1, social: 0, favorability: 20 },
        { identity: "npp:closer", economic: 0, social: 1, favorability: 40 },
      ],
    });
    expect(preferences).toEqual(["npp:closer", "npp:near", "npp:far"]);
  });
});
