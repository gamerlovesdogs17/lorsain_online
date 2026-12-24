import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { processNpcProvincialLeadership } from "./npcProvincialHost";

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-npcprov" });
  Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
  const now = new Date("2028-03-01T12:00:00Z");
  const first = new ObjectId();
  const second = new ObjectId();
  const player = new ObjectId();
  memory.seed("gameState", [
    { _id: "current", countryId: "TER", startingYear: 2028, currentTurn: 10 },
  ]);
  memory.seed("countryGameStates", [{ _id: "TER", countryId: "TER" }]);
  memory.seed("npps", [
    {
      _id: first,
      countryId: "TER",
      name: "Senior Delegate",
      party: "1",
      homeState: "P01",
      retiredAt: null,
    },
    {
      _id: second,
      countryId: "TER",
      name: "Second Delegate",
      party: "2",
      homeState: "P01",
      retiredAt: null,
    },
  ]);
  memory.seed("characters", [
    {
      _id: player,
      countryId: "TER",
      name: "Player Delegate",
      party: "1",
      homeState: "P02",
    },
  ]);
  memory.seed("statePartyOrg", [
    {
      _id: "TER:P01:1",
      countryId: "TER",
      stateId: "P01",
      partyId: "1",
      organizationUnits: 30,
      organization: 30,
      chairId: null,
      viceChairId: null,
    },
    {
      _id: "TER:P01:2",
      countryId: "TER",
      stateId: "P01",
      partyId: "2",
      organizationUnits: 20,
      organization: 20,
      chairId: null,
      viceChairId: null,
    },
    {
      _id: "TER:P02:1",
      countryId: "TER",
      stateId: "P02",
      partyId: "1",
      organizationUnits: 10,
      organization: 10,
      chairId: null,
      viceChairId: null,
    },
  ]);
  return { db, memory, now, first, second };
}

describe("NPC provincial leadership host", () => {
  it("opens one NPC presiding-officer motion and leaves player-led provinces alone", async () => {
    const f = fixture();
    const first = await processNpcProvincialLeadership(f.db, { now: f.now, currentTurn: 10 });
    expect(first.leadershipMotionsOpened).toBe(1);
    const row = await f.db.collection("countryGameStates").findOne({ _id: "TER" as never });
    const motions = (row?.terenaProvincialMotions ?? []) as Array<Record<string, unknown>>;
    expect(motions).toHaveLength(1);
    expect(motions[0]).toMatchObject({
      provinceId: "P01",
      kind: "leadership",
      status: "open",
      candidateIdentity: `npp:${f.first.toHexString()}`,
      sponsorIdentity: `npp:${f.second.toHexString()}`,
      openedTurn: 10,
      closesTurn: 11,
    });
    expect(motions[0]?.openedDate).toMatch(/^2028-\d{2}-\d{2}$/);

    const second = await processNpcProvincialLeadership(f.db, { now: f.now, currentTurn: 11 });
    expect(second.leadershipMotionsOpened).toBe(0);
  });
});
