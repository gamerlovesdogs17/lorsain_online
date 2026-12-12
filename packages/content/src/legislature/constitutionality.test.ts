import { describe, expect, it } from "vitest";
import {
  assessBillConstitutionality,
  constitutionalityRejection,
  FOUNDING_CONSTITUTIONAL_ORDER,
} from "./constitutionality";

describe("assessBillConstitutionality", () => {
  it("rejects sole-party registration under competitive multiparty order", () => {
    const assessment = assessBillConstitutionality(
      [
        {
          provisionId: "PROV_ELECTION_ADMIN",
          optionId: "sole_party_registration",
          issueId: "ISS_REFORM",
          direction: -1,
          magnitude: 1,
          fiscalImpact: null,
        },
      ],
      FOUNDING_CONSTITUTIONAL_ORDER,
    );
    expect(assessment.status).toBe("constitutionally_unavailable");
    expect(constitutionalityRejection(assessment)?.code).toBe("CONSTITUTIONALLY_UNAVAILABLE");
  });

  it("allows ordinary catalogue choices under founding order", () => {
    const assessment = assessBillConstitutionality(
      [
        {
          provisionId: "PROV_DONOR_DISCLOSURE",
          optionId: "rapid_disclosure",
          issueId: "ISS_REFORM",
          direction: 0.5,
          magnitude: 0.5,
          fiscalImpact: null,
        },
      ],
      FOUNDING_CONSTITUTIONAL_ORDER,
    );
    expect(assessment.status).toBe("no_obvious_conflict");
    expect(constitutionalityRejection(assessment)).toBeNull();
  });
});
