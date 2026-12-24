import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { processNpcPartyOrganization } from "./npcPartyOrganizationHost";

const NOW = new Date("2028-04-01T12:00:00Z");

describe("NPC party and faction organization host", () => {
  it("fills a vacant NPC party chair from active party members and skips protected seats", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const assemblyMember = new ObjectId();
    const influentialMember = new ObjectId();
    const staleChair = new ObjectId();
    const playerChair = new ObjectId();
    const viceChair = new ObjectId();
    const fourthPartyChair = new ObjectId();
    memory.seed("politicalParties", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        sequentialId: 1,
        chairId: null,
        chairNppId: null,
        viceChairId: null,
        isDefunct: false,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        sequentialId: 2,
        chairId: playerChair,
        chairNppId: staleChair,
        viceChairId: null,
        isDefunct: false,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        sequentialId: 3,
        chairId: null,
        chairNppId: null,
        viceChairId: viceChair,
        isDefunct: false,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        sequentialId: 4,
        chairId: null,
        chairNppId: null,
        viceChairId: null,
        isDefunct: false,
      },
    ]);
    memory.seed("nationalPartyElections", [
      { _id: new ObjectId(), countryId: "TER", partyId: "4", position: "chair", status: "voting" },
    ]);
    memory.seed("npps", [
      {
        _id: assemblyMember,
        countryId: "TER",
        name: "Assembly Chair",
        party: "1",
        retiredAt: null,
        currentOffice: "terAssembly",
        politicalInfluence: 10,
        favorability: 55,
        personality: { ambition: 50 },
      },
      {
        _id: influentialMember,
        countryId: "TER",
        name: "Influential Member",
        party: "1",
        retiredAt: null,
        currentOffice: null,
        politicalInfluence: 95,
        favorability: 90,
        personality: { ambition: 90 },
      },
      {
        _id: staleChair,
        countryId: "TER",
        name: "Stale Chair",
        party: "2",
        retiredAt: null,
        currentOffice: "terAssembly",
      },
      {
        _id: fourthPartyChair,
        countryId: "TER",
        name: "Fourth Party",
        party: "4",
        retiredAt: null,
        currentOffice: "terAssembly",
      },
    ]);

    const first = await processNpcPartyOrganization(db, { now: NOW, currentTurn: 20 });
    expect(first.partyChairsFilled).toBe(1);
    const partyOne = await db.collection("politicalParties").findOne({ sequentialId: 1 });
    expect(String(partyOne?.chairNppId)).toBe(assemblyMember.toHexString());
    const partyTwo = await db.collection("politicalParties").findOne({ sequentialId: 2 });
    expect(partyTwo?.chairId).toEqual(playerChair);
    expect(String(partyTwo?.chairNppId)).toBe(staleChair.toHexString());
    const partyThree = await db.collection("politicalParties").findOne({ sequentialId: 3 });
    expect(partyThree?.chairNppId ?? null).toBeNull();
    const partyFour = await db.collection("politicalParties").findOne({ sequentialId: 4 });
    expect(partyFour?.chairNppId ?? null).toBeNull();

    const second = await processNpcPartyOrganization(db, { now: NOW, currentTurn: 21 });
    expect(second.partyChairsFilled).toBe(0);
  });

  it("fills a vacant faction chair with an eligible member and updates membership", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const caucusId = new ObjectId();
    const skippedCaucusId = new ObjectId();
    const member = new ObjectId();
    const nonMember = new ObjectId();
    const formerChair = new ObjectId();
    memory.seed("npps", [
      {
        _id: member,
        countryId: "TER",
        name: "Faction Member",
        party: "1",
        retiredAt: null,
        homeState: "P01",
        factionId: caucusId,
        currentOffice: "terAssembly",
        politicalInfluence: 20,
        favorability: 60,
        personality: { ambition: 60 },
      },
      {
        _id: nonMember,
        countryId: "TER",
        name: "Outside Member",
        party: "1",
        retiredAt: null,
        homeState: "P01",
        factionId: null,
        currentOffice: null,
        politicalInfluence: 80,
        favorability: 80,
        personality: { ambition: 80 },
      },
      {
        _id: formerChair,
        countryId: "TER",
        name: "Former Chair",
        party: "1",
        retiredAt: null,
        homeState: "P01",
        currentOffice: "terAssembly",
      },
    ]);
    memory.seed("caucuses", [
      {
        _id: caucusId,
        countryId: "TER",
        partyId: "1",
        name: "Caucus One",
        chairId: null,
        chairNppId: null,
        disbandedAt: null,
      },
      {
        _id: skippedCaucusId,
        countryId: "TER",
        partyId: "1",
        name: "Caucus Two",
        chairId: null,
        chairNppId: null,
        disbandedAt: null,
      },
    ]);
    memory.seed("caucusChairElections", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        caucusId: skippedCaucusId,
        partyId: "1",
        status: "voting",
      },
    ]);
    memory.seed("caucusMemberships", [
      {
        _id: new ObjectId(),
        caucusId,
        countryId: "TER",
        partyId: "1",
        memberType: "npp",
        memberId: member,
        role: "member",
        status: "active",
      },
      {
        _id: new ObjectId(),
        caucusId,
        countryId: "TER",
        partyId: "1",
        memberType: "npp",
        memberId: formerChair,
        role: "chair",
        status: "active",
      },
    ]);

    const first = await processNpcPartyOrganization(db, { now: NOW, currentTurn: 30 });
    expect(first.caucusChairsFilled).toBe(1);
    const caucus = await db.collection("caucuses").findOne({ _id: caucusId });
    expect(String(caucus?.chairNppId)).toBe(member.toHexString());
    const skipped = await db.collection("caucuses").findOne({ _id: skippedCaucusId });
    expect(skipped?.chairNppId ?? null).toBeNull();
    const memberships = await db.collection("caucusMemberships").find({ caucusId }).toArray();
    expect(memberships.find((row) => String(row.memberId) === member.toHexString())?.role).toBe(
      "chair"
    );
    expect(
      memberships.find((row) => String(row.memberId) === formerChair.toHexString())?.role
    ).toBe("member");

    const second = await processNpcPartyOrganization(db, { now: NOW, currentTurn: 31 });
    expect(second.caucusChairsFilled).toBe(0);
  });

  it("sets a bounded state-party investment budget only for active NPC state officers", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const stateChair = new ObjectId();
    const playerChair = new ObjectId();
    memory.seed("npps", [
      {
        _id: stateChair,
        countryId: "TER",
        name: "State Chair",
        party: "1",
        homeState: "P01",
        retiredAt: null,
        personality: { ambition: 70 },
      },
    ]);
    memory.seed("statePartyOrg", [
      {
        _id: "TER:P01:1",
        countryId: "TER",
        stateId: "P01",
        partyId: "1",
        chairId: stateChair,
        viceChairId: null,
        treasury: 400_000,
        politicalStrength: 10,
        psInvestmentBudget: 0,
      },
      {
        _id: "TER:P01:2",
        countryId: "TER",
        stateId: "P01",
        partyId: "2",
        chairId: playerChair,
        viceChairId: null,
        treasury: 400_000,
        politicalStrength: 10,
        psInvestmentBudget: 0,
      },
      {
        _id: "TER:P02:1",
        countryId: "TER",
        stateId: "P02",
        partyId: "1",
        chairId: stateChair,
        viceChairId: null,
        treasury: 400_000,
        politicalStrength: 10,
        psInvestmentBudget: 0,
      },
    ]);

    const first = await processNpcPartyOrganization(db, { now: NOW, currentTurn: 40 });
    expect(first.stateBudgetsUpdated).toBe(1);
    const updated = await db.collection("statePartyOrg").findOne({ _id: "TER:P01:1" as never });
    expect(updated?.psInvestmentBudget).toBeGreaterThan(0);
    expect(updated?.psInvestmentBudget).toBeLessThanOrEqual(20_000);
    expect(
      (await db.collection("statePartyOrg").findOne({ _id: "TER:P01:2" as never }))
        ?.psInvestmentBudget
    ).toBe(0);
    expect(
      (await db.collection("statePartyOrg").findOne({ _id: "TER:P02:1" as never }))
        ?.psInvestmentBudget
    ).toBe(0);

    const second = await processNpcPartyOrganization(db, { now: NOW, currentTurn: 41 });
    expect(second.stateBudgetsUpdated).toBe(0);
  });
});
