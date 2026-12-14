import { describe, expect, it } from "vitest";
import { evaluateNpcEndorsementRequest } from "./endorsement-request";

describe("evaluateNpcEndorsementRequest", () => {
  it("accepts aligned same-party requests", () => {
    const d = evaluateNpcEndorsementRequest({
      ideologyDistance: 0.1,
      affinity: 0.1,
      partyLoyalty: 0.7,
      sameParty: true,
      relationshipsAutonomy: true,
    });
    expect(d.accept).toBe(true);
  });

  it("refuses when relationships autonomy is off", () => {
    const d = evaluateNpcEndorsementRequest({
      ideologyDistance: 0,
      affinity: 1,
      partyLoyalty: 1,
      sameParty: true,
      relationshipsAutonomy: false,
    });
    expect(d.accept).toBe(false);
    expect(d.reason).toBe("autonomy_off");
  });

  it("opposes rivals", () => {
    const d = evaluateNpcEndorsementRequest({
      ideologyDistance: 0.9,
      affinity: -0.5,
      partyLoyalty: 0.2,
      sameParty: false,
      relationshipsAutonomy: true,
    });
    expect(d.accept).toBe(false);
    expect(d.reason).toBe("opposed");
  });
});
