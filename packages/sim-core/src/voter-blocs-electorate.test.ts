import { describe, expect, it } from "vitest";
import {
  blocCandidateUtility,
  ideologicalFit,
  ideologyFromIssuePositions,
  supportFromVoterBlocs,
} from "./voter-blocs-electorate";
import { getVoterBlocsForConstituency } from "@lorsain/content/voter-blocs";

describe("voter-bloc ideological compatibility", () => {
  it("rewards positions that match bloc lean and punishes opposing ones", () => {
    const pack = getVoterBlocsForConstituency("C001");
    expect(pack).toBeTruthy();
    const laborish = pack!.blocs.find((b) => (b.partyHabit.PARTY_LAB ?? 0) > 0.3) ?? pack!.blocs[0]!;
    const climate = { nationalSalience: { ISS_LABOR: 0.8, ISS_WELFARE: 0.7 } };

    const proLabor = {
      id: "pro",
      partyId: "PARTY_LAB",
      positions: { ISS_LABOR: 0.8, ISS_WELFARE: 0.7, ISS_HOUSING: 0.5 },
    };
    const antiLabor = {
      id: "anti",
      partyId: "PARTY_NU",
      positions: { ISS_LABOR: -0.8, ISS_WELFARE: -0.7, ISS_HOUSING: -0.4 },
    };

    const uPro = blocCandidateUtility(laborish, proLabor, climate);
    const uAnti = blocCandidateUtility(laborish, antiLabor, climate);
    expect(uPro).toBeGreaterThan(uAnti);

    const support = supportFromVoterBlocs({
      constituencyId: "C001",
      candidates: [proLabor, antiLabor],
      climate,
      seed: 3,
    })!;
    expect(support.pro).toBeGreaterThan(support.anti);
  });

  it("ideologicalFit drops when ideology moves away from the bloc", () => {
    const pack = getVoterBlocsForConstituency("C001")!;
    const bloc = pack.blocs[0]!;
    const close = ideologicalFit(bloc, { ...bloc.ideology });
    const far = ideologicalFit(bloc, {
      economic: -(bloc.ideology?.economic ?? 0),
      social: -(bloc.ideology?.social ?? 0),
      authority: -(bloc.ideology?.authority ?? 0),
      green: -(bloc.ideology?.green ?? 0),
      nationalism: -(bloc.ideology?.nationalism ?? 0),
      globalism: -(bloc.ideology?.globalism ?? 0),
    });
    expect(close).toBeGreaterThan(far);
  });

  it("maps issue positions onto ideology axes", () => {
    const left = ideologyFromIssuePositions({ ISS_LABOR: 1, ISS_WELFARE: 1 });
    const right = ideologyFromIssuePositions({ ISS_LABOR: -1, ISS_WELFARE: -1 });
    expect((left.economic ?? 0)).toBeGreaterThan(right.economic ?? 0);
  });

  it("keeps multi-party competition and regional seeds stable", () => {
    const parties = [
      "PARTY_LAB",
      "PARTY_NU",
      "PARTY_CR",
      "PARTY_GRN",
      "PARTY_RL",
      "PARTY_PM",
      "PARTY_IND",
    ] as const;
    const candidates = parties.map((partyId) => ({
      id: `cand-${partyId}`,
      partyId,
      positions:
        partyId === "PARTY_LAB"
          ? { ISS_LABOR: 0.7, ISS_WELFARE: 0.6 }
          : partyId === "PARTY_NU"
            ? { ISS_LABOR: -0.5, ISS_WELFARE: -0.4 }
            : { ISS_LABOR: 0, ISS_WELFARE: 0 },
    }));

    const a = supportFromVoterBlocs({ constituencyId: "C001", candidates, seed: 1 })!;
    const b = supportFromVoterBlocs({ constituencyId: "C001", candidates, seed: 2 })!;
    for (const c of candidates) {
      expect(a[c.id]!).toBeGreaterThan(0.02);
      expect(Math.abs(a[c.id]! - b[c.id]!)).toBeLessThan(0.08);
    }
    expect(a["cand-PARTY_LAB"]! + a["cand-PARTY_NU"]!).toBeGreaterThan(0.25);
  });
});
