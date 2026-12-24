import { beforeEach, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createMockDb } from "@/lib/test-utils/mockDb";
import CampaignManagerPage from "./page";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  db: vi.fn(),
  redirect: vi.fn(),
  enabled: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getAuthUserWithCharacter: mocks.auth }));
vi.mock("@/lib/countryAccess", () => ({ getEnabledCountryIdsFromDb: mocks.enabled }));
vi.mock("@/lib/mongodb", () => ({ getDb: mocks.db }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/constants/countries", () => ({ getCountryConfig: () => ({}) }));
vi.mock("@/lib/country/countryIdentity", () => ({ loadCountryNameOverrides: async () => ({}) }));
vi.mock("@/lib/db/collections/gameState", () => ({ getGameStatePreset: async () => "1991" }));
vi.mock("@/lib/campaignManager/countryView", () => ({
  campaignManagerCountryView: () => ({
    countryName: "United Kingdom",
    regionNoun: "Region",
    regionNounPlural: "Regions",
    nationalChamberKeys: ["commons"],
  }),
}));
vi.mock("./CampaignManagerClient", () => ({ default: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enabled.mockResolvedValue(["TER", "CA", "UK", "US"]);
});

it.each([null, { hasCharacter: false, character: null }])(
  "serves a linked public result without requiring a character (%j)",
  async (viewer) => {
    const db = createMockDb();
    const id = new ObjectId();
    db.collection("elections").findOne.mockResolvedValue({
      _id: id,
      electionType: "commons",
      countryId: "UK",
    });
    db.collection("states").find.mockReturnValue({
      toArray: async () => [{ _id: "SCO", name: "Scotland" }],
    });
    db.collection("countryGameStates").findOne.mockResolvedValue(null);
    mocks.db.mockResolvedValue(db);
    mocks.auth.mockResolvedValue(viewer);
    const page = await CampaignManagerPage({
      searchParams: Promise.resolve({ race: id.toHexString() }),
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(page.props).toMatchObject({
      countryId: "UK",
      characterId: "",
      homeRegionId: null,
      initialRaceKey: id.toHexString(),
    });
  }
);

it("opens on the single playable country when no character exists", async () => {
  mocks.enabled.mockResolvedValue(["TER"]);
  const db = createMockDb();
  db.collection("elections").findOne.mockResolvedValue(null);
  db.collection("states").find.mockReturnValue({ toArray: async () => [] });
  db.collection("countryGameStates").findOne.mockResolvedValue(null);
  mocks.db.mockResolvedValue(db);
  mocks.auth.mockResolvedValue(null);
  const page = await CampaignManagerPage({ searchParams: Promise.resolve({}) });
  expect(page.props.countryId).toBe("TER");
});

it("ignores a country query that is not playable in this world", async () => {
  mocks.enabled.mockResolvedValue(["TER"]);
  const db = createMockDb();
  db.collection("elections").findOne.mockResolvedValue(null);
  db.collection("states").find.mockReturnValue({ toArray: async () => [] });
  db.collection("countryGameStates").findOne.mockResolvedValue(null);
  mocks.db.mockResolvedValue(db);
  mocks.auth.mockResolvedValue(null);
  const page = await CampaignManagerPage({
    searchParams: Promise.resolve({ country: "US" }),
  });
  expect(page.props.countryId).toBe("TER");
});

it("expands a short Canadian region filter before matching stored races", async () => {
  const db = createMockDb();
  db.collection("states").find.mockReturnValue({
    toArray: async () => [{ _id: "CA_NT", name: "Northwest Territories" }],
  });
  db.collection("countryGameStates").findOne.mockResolvedValue(null);
  mocks.db.mockResolvedValue(db);
  mocks.auth.mockResolvedValue(null);
  const page = await CampaignManagerPage({
    searchParams: Promise.resolve({ country: "CA", region: "NT" }),
  });
  expect(page.props.countryId).toBe("CA");
  expect(page.props.initialFilter.regionId).toBe("CA_NT");
});
