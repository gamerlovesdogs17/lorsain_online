import { describe, expect, it } from "vitest";
import {
  compileStartingPopulation,
  type StartingPopulationInput,
  type CanonFigure,
} from "./startingPopulation";

function input(): StartingPopulationInput {
  const person = (id: string, roles: CanonFigure["roles"]): CanonFigure => ({
    id,
    name: id,
    party_id: "A",
    home_province_id: "FDV",
    birth_date: "1970-01-01",
    sex: "F",
    ideology: { economic: 0.4, social: 0.2 },
    traits: { ambition: 0.7, partyLoyalty: 0.8 },
    roles,
  });
  return {
    figures: [
      person("president", [{ type: "president" }]),
      person("speaker", [
        { type: "assembly_member", constituency_id: "C001" },
        { type: "assembly_speaker" },
      ]),
      person("minister", [{ type: "minister", portfolio: "finance" }]),
    ],
    districts: [
      {
        constituency_id: "C001",
        seats: 1,
        candidates: [{ id: "speaker", party_id: "A" }],
        result: { elected: ["speaker"] },
        party_seats: { A: 1, PARTY_IND: 0 },
      },
    ],
    provinces: ["FDV"],
    partyIds: ["A", "PARTY_IND"],
    nationalPartySeats: { A: 1, PARTY_IND: 0 },
    presidentId: "president",
    speakerId: "speaker",
    ministerSeats: { finance: "minister_of_finance" },
  };
}

describe("portable canonical opening population compiler", () => {
  it("keeps canonical identities and translates the native policy and personality units", () => {
    const result = compileStartingPopulation(input());
    expect(result.people[0].ideology).toEqual({ economic: 0.4, social: 0.2 });
    expect(result.people[0].nativePolicies).toEqual({ economic: -2, social: -1 });
    expect(result.people[0].nativePersonality).toEqual({ ambition: 70, loyalty: 80 });
    expect(result.offices).toHaveLength(3);
    expect(result.offices.filter((row) => row.type === "terAssembly")).toHaveLength(1);
    expect(result.offices.find((row) => row.type === "speaker")?.personId).toBe("speaker");
    expect(result.ministries).toEqual([
      { personId: "minister", positionId: "minister_of_finance" },
    ]);
    expect(result.pendingRoles).toEqual([]);
  });
  it("rejects a changed election winner or mandate rather than silently rewriting canon", () => {
    const changed = input();
    changed.districts[0].result.elected = ["minister"];
    expect(() => compileStartingPopulation(changed)).toThrow(/winner/);
    const wrongDistrict = input();
    wrongDistrict.figures[1].roles[0].constituency_id = "C002";
    expect(() => compileStartingPopulation(wrongDistrict)).toThrow(/mandate/);
    const empty = input();
    empty.districts[0].result.elected = [];
    expect(() => compileStartingPopulation(empty)).toThrow(/Incomplete chamber/);
  });
  it("rejects district and national total drift independently", () => {
    const district = input();
    district.districts[0].party_seats.A = 0;
    expect(() => compileStartingPopulation(district)).toThrow(/District party seats/);
    const national = input();
    national.nationalPartySeats.A = 2;
    expect(() => compileStartingPopulation(national)).toThrow(/National party seats/);
  });
  it("requires unique identities, legitimate homes, bounded ideology and a full ministry roster", () => {
    const duplicate = input();
    duplicate.figures.push(duplicate.figures[0]);
    expect(() => compileStartingPopulation(duplicate)).toThrow(/Duplicate/);
    const home = input();
    home.figures[0].home_province_id = "unknown";
    expect(() => compileStartingPopulation(home)).toThrow(/home or party/);
    const ideology = input();
    ideology.figures[0].ideology.economic = Number.NaN;
    expect(() => compileStartingPopulation(ideology)).toThrow(/ideology/);
    const ministers = input();
    ministers.figures.pop();
    expect(() => compileStartingPopulation(ministers)).toThrow(/Ministerial roster/);
  });
});
