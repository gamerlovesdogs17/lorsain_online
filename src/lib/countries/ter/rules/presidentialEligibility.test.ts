import { describe, expect, it } from "vitest";
import {
  terenaOpeningPresidentialFacts,
  terenaPresidentialEligibility,
  type TerenaPresidentialFacts,
} from "./presidentialEligibility";
import figures from "../data/terena_starting_figures.json";

const facts = (): TerenaPresidentialFacts => ({
  source: "explicit-fixture-attestation",
  birthDate: "1990-01-01",
  citizenship: "TER",
  residenceYearsLowerBound: 10,
  attestedAsOf: "2028-01-01",
  nationalOfficeDisqualifications: [],
});
const evaluate = (
  record: TerenaPresidentialFacts | undefined = facts(),
  activeDuties: string[] = [],
  electedTerms = 0
) =>
  terenaPresidentialEligibility({
    facts: record,
    activeDuties,
    electedTerms,
    pollDate: "2028-10-14",
    asOfDate: "2028-08-01",
  });

describe("canonical presidential public-law eligibility", () => {
  it("measures exact age on election day rather than birth year or filing date", () => {
    expect(evaluate({ ...facts(), birthDate: "1993-10-14" })).toMatchObject({
      eligible: true,
      ageOnPollDay: 35,
    });
    expect(evaluate({ ...facts(), birthDate: "1993-10-15" })).toMatchObject({
      eligible: false,
      ageOnPollDay: 34,
    });
    expect(evaluate({ ...facts(), birthDate: "1992-02-30" }).eligible).toBe(false);
  });
  it("does not replace missing citizenship or residence proof with country membership", () => {
    expect(
      terenaPresidentialEligibility({
        activeDuties: [],
        electedTerms: 0,
        pollDate: "2028-10-14",
        asOfDate: "2028-08-01",
      }).eligible
    ).toBe(false);
    expect(evaluate({ ...facts(), citizenship: "other" }).eligible).toBe(false);
    expect(evaluate({ ...facts(), residenceYearsLowerBound: 9 }).eligible).toBe(false);
    expect(evaluate({ ...facts(), attestedAsOf: "2029-01-01" }).eligible).toBe(false);
  });
  it("preserves the elected-term limit and permitted campaigning duties", () => {
    expect(
      evaluate(facts(), ["national_assembly_member", "cabinet_minister", "provincial_governor"], 1)
        .eligible
    ).toBe(true);
    expect(evaluate(facts(), [], 2).eligible).toBe(false);
    expect(evaluate(facts(), ["constitutional_court_judge"]).eligible).toBe(false);
    expect(evaluate(facts(), ["active_military_commission"]).eligible).toBe(false);
  });
  it("requires a legally operative national-office restriction, not an ordinary conviction", () => {
    const ordinaryConviction = {
      ...facts(),
      ordinaryConvictions: ["non-disqualifying conviction"],
    };
    expect(evaluate(ordinaryConviction).eligible).toBe(true);
    const restriction = {
      authorityId: "actual-judgment",
      kind: "national-office-ban" as const,
      from: "2028-01-01",
      through: "2028-12-31",
    };
    expect(evaluate({ ...facts(), nationalOfficeDisqualifications: [restriction] }).eligible).toBe(
      false
    );
    expect(
      evaluate({
        ...facts(),
        nationalOfficeDisqualifications: [
          { ...restriction, from: "2020-01-01", through: "2021-01-01" },
        ],
      }).eligible
    ).toBe(true);
    expect(
      evaluate({
        ...facts(),
        nationalOfficeDisqualifications: [{ ...restriction, from: "2028-10-01" }],
      }).eligible
    ).toBe(false);
    expect(
      evaluate({
        ...facts(),
        nationalOfficeDisqualifications: [{ ...restriction, authorityId: "" }],
      }).eligible
    ).toBe(false);
  });
  it("limits approved opening attestations to the eighteen named identities", () => {
    const approved = figures.figures.flatMap((person) => {
      const record = terenaOpeningPresidentialFacts(person);
      return record ? [{ person, record }] : [];
    });
    expect(approved).toHaveLength(18);
    expect(
      approved.every(
        ({ person, record }) => person.presidential_status && record.birthDate === person.birth_date
      )
    ).toBe(true);
    const incumbent = approved.find(({ person }) => person.id === "NPC001")!;
    expect(evaluate(incumbent.record, [], 2).eligible).toBe(false);
    expect(
      terenaOpeningPresidentialFacts({ id: "NPC530", birth_date: "1970-01-01" })
    ).toBeUndefined();
  });
});
