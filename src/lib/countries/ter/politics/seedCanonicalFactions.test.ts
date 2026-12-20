import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { seedCanonicalFactions } from "@/lib/countries/ter/seedCanonicalFactions";
import { terenaOpeningId } from "@/lib/countries/ter/openingIds";
import canonParties from "@/lib/countries/ter/data/terena_parties.json";
import startingFigures from "@/lib/countries/ter/data/terena_starting_figures.json";
import {
  canonicalFactionPlatform,
  canonicalPartyPlatform,
} from "@/lib/countries/ter/politics/rules";

async function seedWorld() {
  const db = createInMemoryDb();
  await db.collection("gameState").insertOne({
    _id: "current",
    preset: "2028-default",
    currentTurn: 3,
  } as never);
  const partySeq = new Map<string, number>();
  let seq = 1;
  for (const party of canonParties.parties) {
    if (party.organization_type !== "membership_party") continue;
    partySeq.set(party.id, seq);
    await db.collection("politicalParties").insertOne({
      _id: new ObjectId(),
      sequentialId: seq,
      countryId: "TER",
      name: party.name,
      abbreviation: party.short,
      color: party.color,
      economicPosition: 0,
      socialPosition: 0,
      chairId: null,
      viceChairId: null,
      treasurerId: null,
      committeeIds: [],
      memberCount: 0,
      isDefault: true,
      createdBy: null,
      treasury: 0,
      nationalTaxRate: 0,
      politicalStrength: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);
    seq += 1;
  }
  const nppDocs = startingFigures.figures.map((figure, index) => ({
    _id: terenaOpeningId("npp", figure.id),
    sequentialId: index + 1,
    countryId: "TER",
    name: figure.name,
    party:
      figure.party_id && figure.party_id !== "PARTY_IND"
        ? String(partySeq.get(figure.party_id))
        : "independent",
    homeState: figure.home_province_id,
    policies: { economic: 0, social: 0 },
    currentOffice: null,
    politicalInfluence: 10,
    favorability: 50,
    personality: { loyalty: 50, stubbornness: 50 },
    factionId: null,
    retiredAt: null,
    generatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  }));
  if (nppDocs.length > 0) {
    await db.collection("npps").insertMany(nppDocs as never[]);
  }
  return db;
}

describe("seedCanonicalFactions", () => {
  it("creates all 15 canonical factions, memberships, chairs and platforms idempotently", async () => {
    const db = await seedWorld();
    const handle = db as unknown as Db;
    const first = await seedCanonicalFactions(handle, { now: new Date("2028-12-01T00:00:00Z") });
    expect(first.caucusesInserted).toBe(15);
    expect(first.caucusesPreserved).toBe(0);
    expect(first.chairsAssigned).toBe(15);

    const caucuses = (await db
      .collection("caucuses")
      .find({ countryId: "TER" })
      .toArray()) as Array<{
      canonicalId?: string | null;
      canonicalShare?: number | null;
      organizationInfluence?: number;
      chairNppId?: unknown;
      issuePositions?: Record<string, number>;
    }>;
    expect(caucuses).toHaveLength(15);
    expect(new Set(caucuses.map((row) => row.canonicalId)).size).toBe(15);
    expect(caucuses.every((row) => row.chairNppId)).toBe(true);
    expect(caucuses.every((row) => (row.canonicalShare ?? 0) > 0)).toBe(true);
    expect(caucuses.every((row) => (row.organizationInfluence ?? 0) > 0)).toBe(true);

    const factionFigures = startingFigures.figures.filter((figure) => figure.faction_id);
    const memberships = await db
      .collection("caucusMemberships")
      .find({ countryId: "TER", memberType: "npp", status: "active" })
      .toArray();
    expect(memberships).toHaveLength(factionFigures.length);
    expect(first.membershipsInserted).toBe(factionFigures.length);
    const chairMemberships = memberships.filter((row) => row.role === "chair");
    expect(chairMemberships).toHaveLength(15);

    const assigned = await db.collection("npps").countDocuments({ factionId: { $ne: null } });
    expect(assigned).toBe(factionFigures.length);
    const independents = startingFigures.figures.filter(
      (figure) => !figure.party_id || figure.party_id === "PARTY_IND" || !figure.faction_id
    );
    expect(assigned).toBeLessThan(startingFigures.figures.length);
    expect(independents.length).toBeGreaterThan(0);

    const party = (await db.collection("politicalParties").findOne({ abbreviation: "LAB" })) as {
      canonicalPartyId?: string;
      issuePositions?: Record<string, number>;
      platformRevision?: number;
    } | null;
    expect(party?.canonicalPartyId).toBe("PARTY_LAB");
    expect(party?.issuePositions).toEqual(canonicalPartyPlatform("PARTY_LAB"));
    const sd = caucuses.find((row) => row.canonicalId === "FAC_LAB_SD");
    expect(sd?.issuePositions).toEqual(canonicalFactionPlatform("FAC_LAB_SD"));

    // Editing a platform and rerunning must not overwrite the live edit.
    await db
      .collection("politicalParties")
      .updateOne(
        { abbreviation: "LAB" },
        { $set: { "issuePositions.ISS_LABOR": 0.11, platformRevision: 4 } }
      );
    const second = await seedCanonicalFactions(handle, { now: new Date("2028-12-02T00:00:00Z") });
    expect(second.caucusesInserted).toBe(0);
    expect(second.caucusesPreserved).toBe(15);
    expect(second.membershipsInserted).toBe(0);
    const partyAfter = (await db
      .collection("politicalParties")
      .findOne({ abbreviation: "LAB" })) as {
      issuePositions?: Record<string, number>;
      platformRevision?: number;
    } | null;
    expect(partyAfter?.issuePositions?.ISS_LABOR).toBe(0.11);
    expect(partyAfter?.platformRevision).toBe(4);
    expect(await db.collection("caucuses").countDocuments()).toBe(15);
    expect(await db.collection("caucusMemberships").countDocuments()).toBe(factionFigures.length);
  });

  it("preserves an existing gameplay membership move during backfill", async () => {
    const db = await seedWorld();
    const handle = db as unknown as Db;
    const movedFigure = startingFigures.figures.find(
      (figure) => figure.faction_id === "FAC_LAB_SD"
    )!;
    const movedId = terenaOpeningId("npp", movedFigure.id);
    const otherCaucusId = terenaOpeningId("caucus", "FAC_NU_ONE");
    await db
      .collection("npps")
      .updateOne({ _id: movedId }, { $set: { party: "2", factionId: otherCaucusId } });
    // Give the moved NPP an active membership in another caucus so the seed
    // must not create a second active opening membership.
    await db.collection("caucuses").insertOne({
      _id: otherCaucusId,
      slug: "one-nation-caucus",
      previousSlugs: [],
      countryId: "TER",
      partyId: "2",
      name: "One Nation Caucus",
      description: "Existing faction",
      color: "#2a5caa",
      chairId: null,
      chairNppId: null,
      viceChairId: null,
      canonicalId: "FAC_NU_ONE",
      whipMode: "soft",
      treasury: 0,
      taxRate: 0,
      lastElectedTurn: null,
      nextElectionTurn: null,
      termsServed: 0,
      disbandedAt: null,
      createdBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);
    await db.collection("caucusMemberships").insertOne({
      _id: new ObjectId(),
      caucusId: otherCaucusId,
      countryId: "TER",
      partyId: "2",
      memberType: "npp",
      memberId: movedId,
      role: "member",
      status: "active",
      invitedAt: null,
      joinedAt: new Date(),
      joinedAtTurn: 1,
      leftAt: null,
      complianceScore: -1,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);

    const result = await seedCanonicalFactions(handle, { now: new Date() });
    expect(result.caucusesInserted).toBe(14);
    expect(result.caucusesPreserved).toBe(1);
    const membershipsForMoved = (await db
      .collection("caucusMemberships")
      .find({ memberType: "npp", memberId: movedId, status: "active" })
      .toArray()) as Array<{ caucusId: ObjectId }>;
    expect(membershipsForMoved).toHaveLength(1);
    expect(membershipsForMoved[0].caucusId.equals(otherCaucusId)).toBe(true);
    const movedNpp = (await db.collection("npps").findOne({ _id: movedId })) as {
      factionId?: ObjectId | null;
    } | null;
    expect(movedNpp?.factionId?.equals(otherCaucusId)).toBe(true);
  });

  it("does not restore a canonical membership that gameplay left", async () => {
    const db = await seedWorld();
    const handle = db as unknown as Db;
    const leftFigure = startingFigures.figures.find(
      (figure) => figure.faction_id === "FAC_LAB_SD"
    )!;
    const leftId = terenaOpeningId("npp", leftFigure.id);
    const caucusId = terenaOpeningId("caucus", "FAC_LAB_SD");
    const leftAt = new Date("2028-11-01T00:00:00Z");
    await db.collection("caucusMemberships").insertOne({
      _id: new ObjectId(),
      caucusId,
      countryId: "TER",
      partyId: "1",
      memberType: "npp",
      memberId: leftId,
      role: "member",
      status: "left",
      invitedAt: null,
      joinedAt: new Date("2028-10-01T00:00:00Z"),
      joinedAtTurn: 1,
      leftAt,
      complianceScore: -1,
      createdAt: new Date("2028-10-01T00:00:00Z"),
      updatedAt: leftAt,
    } as never);

    await seedCanonicalFactions(handle, { now: new Date("2028-12-01T00:00:00Z") });
    const memberships = (await db
      .collection("caucusMemberships")
      .find({ caucusId, memberType: "npp", memberId: leftId })
      .toArray()) as Array<{ status: string; leftAt?: Date }>;
    expect(memberships).toHaveLength(1);
    expect(memberships[0].status).toBe("left");
    expect(memberships[0].leftAt?.getTime()).toBe(leftAt.getTime());
    const leftNpp = (await db.collection("npps").findOne({ _id: leftId })) as {
      factionId?: ObjectId | null;
    } | null;
    expect(leftNpp?.factionId ?? null).toBeNull();
  });
});
