import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import {
  openTerenaProvincialMotion,
  castTerenaProvincialMotionBallot,
  readTerenaProvincialInstitutions,
  resolveTerenaProvincialMotion,
} from "./provincialAssemblies";

vi.mock("@/lib/news", () => ({
  createSystemNewsPost: vi.fn().mockResolvedValue(undefined),
}));

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  Object.assign(db, { databaseName: "lorsain-2-test-terena-continuity-provincial" });
  Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
  const now = new Date("2028-01-01T00:00:00Z");
  const first = new ObjectId();
  const second = new ObjectId();
  memory.seed("countryGameStates", [{ _id: "TER", countryId: "TER" }]);
  memory.seed("npps", [
    {
      _id: first,
      countryId: "TER",
      name: "Provincial Delegate One",
      party: "1",
      homeState: "P01",
      retiredAt: null,
    },
    {
      _id: second,
      countryId: "TER",
      name: "Provincial Delegate Two",
      party: "2",
      homeState: "P01",
      retiredAt: null,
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
  ]);
  return { db, memory, now, first, second };
}

describe("native Terena provincial institutions", () => {
  it("opens, votes and adopts a weighted provincial priority and leadership motion", async () => {
    const f = fixture();
    const priority = await openTerenaProvincialMotion(f.db, {
      motionId: "priority-motion-1",
      provinceId: "P01",
      title: "Provincial rail priority",
      subject: "Regional rail investment",
      kind: "priority",
      sponsorIdentity: `npp:${f.first.toHexString()}`,
      turn: 10,
      date: "2028-03-01",
      now: f.now,
    });
    expect(priority.ok).toBe(true);
    if (!priority.ok) return;
    for (const [identity, vote] of [
      [`npp:${f.first.toHexString()}`, "for"],
      [`npp:${f.second.toHexString()}`, "against"],
    ] as const) {
      const org = identity === `npp:${f.first.toHexString()}` ? "TER:P01:1" : "TER:P01:2";
      const cast = await castTerenaProvincialMotionBallot(f.db, {
        motionId: priority.motion.id,
        organizationId: org,
        identity,
        vote,
        turn: 10,
        now: f.now,
      });
      expect(cast.ok).toBe(true);
    }
    const resolved = await resolveTerenaProvincialMotion(f.db, {
      motionId: priority.motion.id,
      turn: 11,
      date: "2028-03-02",
      now: f.now,
    });
    expect(resolved.ok && resolved.motion.status).toBe("adopted");
    if (resolved.ok) {
      expect(resolved.outcome).toMatchObject({ yesWeight: 30, noWeight: 20, approved: true });
      expect(resolved.state.priorities.P01).toMatchObject({
        provinceId: "P01",
        subject: "Regional rail investment",
      });
    }

    const leadership = await openTerenaProvincialMotion(f.db, {
      motionId: "leadership-motion-1",
      provinceId: "P01",
      title: "Provincial presiding delegate",
      subject: "Presiding officer election",
      kind: "leadership",
      sponsorIdentity: `npp:${f.first.toHexString()}`,
      candidateIdentity: `npp:${f.first.toHexString()}`,
      turn: 12,
      date: "2028-03-03",
      now: f.now,
    });
    expect(leadership.ok).toBe(true);
    if (!leadership.ok) return;
    for (const [org, identity] of [
      ["TER:P01:1", `npp:${f.first.toHexString()}`],
      ["TER:P01:2", `npp:${f.second.toHexString()}`],
    ] as const) {
      const cast = await castTerenaProvincialMotionBallot(f.db, {
        motionId: leadership.motion.id,
        organizationId: org,
        identity,
        vote: "for",
        turn: 12,
        now: f.now,
      });
      expect(cast.ok).toBe(true);
    }
    const elected = await resolveTerenaProvincialMotion(f.db, {
      motionId: leadership.motion.id,
      turn: 13,
      date: "2028-03-04",
      now: f.now,
    });
    expect(elected.ok && elected.motion.status).toBe("adopted");
    const model = await readTerenaProvincialInstitutions(f.db);
    const assembly = model.assemblies.find((row) => row.provinceId === "P01")!;
    expect(assembly.presidingOfficer).toMatchObject({
      identity: `npp:${f.first.toHexString()}`,
      basis: "elected",
    });
    expect(model.motions).toHaveLength(2);
  });
});
