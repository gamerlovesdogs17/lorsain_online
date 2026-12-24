import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  db: vi.fn(async () => ({})),
  candidatesFind: vi.fn(),
  electionsFind: vi.fn(),
  ensureCampaign: vi.fn(async () => new ObjectId("65b0000000000000000000ff")),
}));

vi.mock("@/lib/api/requireAuth", () => ({ requireAuthWithCharacter: mocks.auth }));
vi.mock("@/lib/mongodb", () => ({ getDb: mocks.db }));
vi.mock("@/lib/db/repositories/electionCandidates", () => ({
  electionCandidatesCollection: () => ({ find: mocks.candidatesFind }),
}));
vi.mock("@/lib/db/repositories/elections", () => ({
  electionsCollection: () => ({ find: mocks.electionsFind }),
}));
vi.mock("@/lib/campaigns/createInitialCampaign", () => ({
  ensureCampaignForCandidate: mocks.ensureCampaign,
}));

import { loadPoliticalOperationsData } from "./loaders";

const characterId = new ObjectId();

function character(countryId: string) {
  return {
    _id: characterId,
    name: "Test Politician",
    countryId,
    homeState: "TER_VAL",
    party: "LAB",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("loadPoliticalOperationsData", () => {
  it("returns Terena race campaigns without the American state organization tools", async () => {
    const electionId = new ObjectId();
    mocks.auth.mockResolvedValue({ ok: true, user: { character: character("TER") } });
    mocks.candidatesFind.mockReturnValue({
      toArray: async () => [{ _id: new ObjectId(), electionId, status: "active" }],
    });
    mocks.electionsFind.mockReturnValue({
      toArray: async () => [
        {
          _id: electionId,
          electionType: "special_president",
          seatId: "TER-special_president",
          countryId: "TER",
        },
      ],
    });

    const data = await loadPoliticalOperationsData();

    expect(data?.hasUsStateOrganization).toBe(false);
    expect(data?.activePresidentialCandidacy).toBeNull();
    expect(data?.activeCampaigns).toMatchObject([
      {
        electionId: electionId.toHexString(),
        electionType: "special_president",
        seatId: "TER-special_president",
        raceHref: "/elections/TER-special_president",
      },
    ]);
    expect(mocks.ensureCampaign).not.toHaveBeenCalled();
  });

  it("keeps the American state organization tools and campaign id for US characters", async () => {
    const electionId = new ObjectId();
    const candidacyId = new ObjectId();
    mocks.auth.mockResolvedValue({ ok: true, user: { character: character("US") } });
    mocks.candidatesFind.mockReturnValue({
      toArray: async () => [{ _id: candidacyId, electionId, status: "active" }],
    });
    mocks.electionsFind.mockReturnValue({
      toArray: async () => [
        {
          _id: electionId,
          electionType: "president",
          seatId: "US-president",
          countryId: "US",
        },
      ],
    });

    const data = await loadPoliticalOperationsData();

    expect(data?.hasUsStateOrganization).toBe(true);
    expect(data?.activePresidentialCandidacy).toEqual({
      electionId: electionId.toHexString(),
      candidateId: candidacyId.toHexString(),
      campaignId: "65b0000000000000000000ff",
    });
    expect(mocks.ensureCampaign).toHaveBeenCalled();
  });

  it("returns null when there is no signed-in character", async () => {
    mocks.auth.mockResolvedValue({ ok: false });
    expect(await loadPoliticalOperationsData()).toBeNull();
  });
});
