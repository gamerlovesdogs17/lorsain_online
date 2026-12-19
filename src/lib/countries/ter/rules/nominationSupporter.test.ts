import { describe, expect, it } from "vitest";
import {
  buildTerenaCivicSupporterRegistration,
  terenaCivicSupporterRegistrationQualifies,
} from "./nominationSupporter";

const receiptId = "1".repeat(24);
const supportId = "2".repeat(24);
const candidateId = "3".repeat(24);
const identity = `npp:${supportId}`;
const candidateIdentity = `npp:${candidateId}`;
const residents = new Map([[identity, "FDV"]]);

function build(
  overrides: Partial<Parameters<typeof buildTerenaCivicSupporterRegistration>[0]> = {}
) {
  return buildTerenaCivicSupporterRegistration({
    receiptId,
    identity,
    candidateIdentity,
    canonicalPartyId: "PARTY_CR",
    contestReceiptId: "contest",
    provinceId: "FDV",
    residents,
    provinces: ["FDV", "KOR"],
    turn: 29,
    at: "2026-12-19T06:00:00Z",
    ...overrides,
  });
}

describe("civic supporter registration rule", () => {
  it("accepts an actual current resident for Civic Reform's authorized contest", () => {
    expect(build()).toEqual({
      receiptId,
      identity,
      candidateIdentity,
      canonicalPartyId: "PARTY_CR",
      contestReceiptId: "contest",
      provinceId: "FDV",
      registeredTurn: 29,
      registeredAt: "2026-12-19T06:00:00Z",
    });
  });

  it("refuses other parties, non-residents, unknown provinces, self-registration and bad receipts", () => {
    expect(() => build({ canonicalPartyId: "PARTY_LAB" })).toThrow("Only Civic Reform");
    expect(() => build({ provinceId: "KOR" })).toThrow("provincial residence");
    expect(() => build({ provinceId: "UNKNOWN" })).toThrow("provincial residence");
    expect(() => build({ residents: new Map() })).toThrow("provincial residence");
    expect(() => build({ identity: candidateIdentity })).toThrow("own civic supporter");
    expect(() => build({ receiptId: "bad" })).toThrow("native identity and contest receipt");
    expect(() => build({ identity: "bad" })).toThrow("native identity and contest receipt");
    expect(() => build({ turn: 0 })).toThrow("native identity and contest receipt");
    expect(() => build({ at: "not-a-date" })).toThrow("native identity and contest receipt");
  });

  it("rechecks current residence, contest scope and filing turn bounds during inspection", () => {
    const registration = build();
    const scope = {
      candidateIdentity,
      canonicalPartyId: "PARTY_CR",
      contestReceiptId: "contest",
      filedTurn: 29,
      currentTurn: 29,
      provinceIds: ["FDV", "KOR"],
      residents,
    };
    expect(terenaCivicSupporterRegistrationQualifies(registration, scope)).toBe(true);
    expect(
      terenaCivicSupporterRegistrationQualifies(registration, {
        ...scope,
        residents: new Map([[identity, "KOR"]]),
      })
    ).toBe(false);
    expect(
      terenaCivicSupporterRegistrationQualifies(registration, {
        ...scope,
        contestReceiptId: "other",
      })
    ).toBe(false);
    expect(
      terenaCivicSupporterRegistrationQualifies(registration, {
        ...scope,
        canonicalPartyId: "PARTY_LAB",
      })
    ).toBe(false);
    expect(
      terenaCivicSupporterRegistrationQualifies(registration, {
        ...scope,
        currentTurn: 28,
      })
    ).toBe(false);
    expect(
      terenaCivicSupporterRegistrationQualifies(
        { ...registration, candidateIdentity: `npp:${"4".repeat(24)}` },
        scope
      )
    ).toBe(false);
    expect(
      terenaCivicSupporterRegistrationQualifies({ ...registration, registeredTurn: 30 }, scope)
    ).toBe(false);
  });
});
