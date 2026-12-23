import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { countPrStv } from "@/lib/elections/rules/prStv";
import {
  castTerenaHumanAssemblyBallot,
  mergeStoredTerenaHumanBallotsIntoCount,
  readTerenaHumanAssemblyBallot,
} from "./humanAssemblyBallot";

const NOW = new Date("2030-05-01T12:00:00Z");

function fixture(overrides?: {
  electionType?: "terAssembly" | "special_terAssembly" | "president";
  status?: string;
  startTurn?: number;
  endTurn?: number;
  totalSeats?: number;
}) {
  const { db, memory } = createTransactionalMemoryDb();
  const electionId = new ObjectId();
  const otherElectionId = new ObjectId();
  const voterId = new ObjectId();
  const outsiderId = new ObjectId();
  const foreignerId = new ObjectId();
  const candidates = [new ObjectId(), new ObjectId(), new ObjectId()];
  const withdrawn = new ObjectId();
  const otherRaceCandidate = new ObjectId();
  memory.seed("elections", [
    {
      _id: electionId,
      countryId: "TER",
      electionType: overrides?.electionType ?? "terAssembly",
      state: "C001",
      status: overrides?.status ?? "active",
      startTurn: overrides?.startTurn ?? 10,
      primaryEndTurn: 18,
      endTurn: overrides?.endTurn ?? 20,
      totalSeats: overrides?.totalSeats ?? 9,
    },
    {
      _id: otherElectionId,
      countryId: "TER",
      electionType: "terAssembly",
      state: "C002",
      status: "active",
      startTurn: 10,
      primaryEndTurn: 18,
      endTurn: 20,
      totalSeats: 4,
    },
  ]);
  memory.seed("electionCandidates", [
    ...candidates.map((id, index) => ({
      _id: id,
      electionId,
      characterId: new ObjectId(),
      characterName: `Candidate ${index + 1}`,
      party: String(index + 1),
      isNPP: true,
      status: "active",
    })),
    {
      _id: withdrawn,
      electionId,
      characterId: new ObjectId(),
      characterName: "Withdrawn Candidate",
      party: "4",
      isNPP: true,
      status: "withdrawn",
    },
    {
      _id: otherRaceCandidate,
      electionId: otherElectionId,
      characterId: new ObjectId(),
      characterName: "Other Race Candidate",
      party: "1",
      isNPP: true,
      status: "active",
    },
  ]);
  memory.seed("characters", [
    {
      _id: voterId,
      countryId: "TER",
      name: "Mira Voss",
      homeState: "P12",
      party: "1",
    },
    {
      _id: outsiderId,
      countryId: "TER",
      name: "Tomas Rell",
      homeState: "P01",
      party: "2",
    },
    {
      _id: foreignerId,
      countryId: "US",
      name: "Dana Price",
      homeState: "P12",
      party: "1",
    },
  ]);
  return {
    db,
    memory,
    electionId,
    voterId,
    outsiderId,
    foreignerId,
    candidates,
    withdrawn,
    otherRaceCandidate,
  };
}

describe("Terena human Assembly ballot command", () => {
  it("records an eligible ranked ballot and returns it through the read path", async () => {
    const f = fixture();
    const preferences = [f.candidates[1]!.toHexString(), f.candidates[0]!.toHexString()];
    const result = await castTerenaHumanAssemblyBallot(f.db, {
      electionId: f.electionId,
      characterId: f.voterId,
      preferences,
      now: NOW,
      currentTurn: 12,
    });
    expect(result.ok).toBe(true);
    const stored = await readTerenaHumanAssemblyBallot(f.db, f.electionId, f.voterId);
    expect(stored).toMatchObject({
      countryId: "TER",
      electionId: f.electionId,
      characterId: f.voterId,
      characterName: "Mira Voss",
      constituencyId: "C001",
      preferences,
      weight: 1,
      castAtTurn: 12,
    });
    expect(await f.db.collection("terenaAssemblyBallots").countDocuments()).toBe(1);
  });

  it("rejects a duplicate ballot and keeps the original ballot unchanged", async () => {
    const f = fixture();
    const first = await castTerenaHumanAssemblyBallot(f.db, {
      electionId: f.electionId,
      characterId: f.voterId,
      preferences: [f.candidates[0]!.toHexString()],
      now: NOW,
      currentTurn: 12,
    });
    expect(first.ok).toBe(true);
    const second = await castTerenaHumanAssemblyBallot(f.db, {
      electionId: f.electionId,
      characterId: f.voterId,
      preferences: [f.candidates[2]!.toHexString()],
      now: new Date(NOW.getTime() + 60_000),
      currentTurn: 13,
    });
    expect(second).toMatchObject({ ok: false, status: 409 });
    const stored = await readTerenaHumanAssemblyBallot(f.db, f.electionId, f.voterId);
    expect(stored?.preferences).toEqual([f.candidates[0]!.toHexString()]);
    expect(stored?.castAtTurn).toBe(12);
    expect(await f.db.collection("terenaAssemblyBallots").countDocuments()).toBe(1);
  });

  it("serializes concurrent duplicate submissions into one recorded ballot", async () => {
    const f = fixture();
    const preferences = [f.candidates[0]!.toHexString()];
    const results = await Promise.all([
      castTerenaHumanAssemblyBallot(f.db, {
        electionId: f.electionId,
        characterId: f.voterId,
        preferences,
        now: NOW,
        currentTurn: 12,
      }),
      castTerenaHumanAssemblyBallot(f.db, {
        electionId: f.electionId,
        characterId: f.voterId,
        preferences: [f.candidates[1]!.toHexString()],
        now: NOW,
        currentTurn: 12,
      }),
    ]);
    expect(results.filter((row) => row.ok)).toHaveLength(1);
    expect(results.filter((row) => !row.ok && row.status === 409)).toHaveLength(1);
    expect(await f.db.collection("terenaAssemblyBallots").countDocuments()).toBe(1);
  });

  it("rejects non-resident, non-Terena, closed, upcoming and out-of-window voters", async () => {
    const f = fixture();
    const preferences = [f.candidates[0]!.toHexString()];
    expect(
      await castTerenaHumanAssemblyBallot(f.db, {
        electionId: f.electionId,
        characterId: f.outsiderId,
        preferences,
        now: NOW,
        currentTurn: 12,
      })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      await castTerenaHumanAssemblyBallot(f.db, {
        electionId: f.electionId,
        characterId: f.foreignerId,
        preferences,
        now: NOW,
        currentTurn: 12,
      })
    ).toMatchObject({ ok: false, status: 403 });
    expect(
      await castTerenaHumanAssemblyBallot(f.db, {
        electionId: f.electionId,
        characterId: f.voterId,
        preferences,
        now: NOW,
        currentTurn: 9,
      })
    ).toMatchObject({ ok: false, status: 409 });
    expect(
      await castTerenaHumanAssemblyBallot(f.db, {
        electionId: f.electionId,
        characterId: f.voterId,
        preferences,
        now: NOW,
        currentTurn: 20,
      })
    ).toMatchObject({ ok: false, status: 409 });

    const upcoming = fixture({ status: "upcoming" });
    expect(
      await castTerenaHumanAssemblyBallot(upcoming.db, {
        electionId: upcoming.electionId,
        characterId: upcoming.voterId,
        preferences: [upcoming.candidates[0]!.toHexString()],
        now: NOW,
        currentTurn: 12,
      })
    ).toMatchObject({ ok: false, status: 409 });

    const completed = fixture({ status: "completed" });
    expect(
      await castTerenaHumanAssemblyBallot(completed.db, {
        electionId: completed.electionId,
        characterId: completed.voterId,
        preferences: [completed.candidates[0]!.toHexString()],
        now: NOW,
        currentTurn: 12,
      })
    ).toMatchObject({ ok: false, status: 409 });
  });

  it("validates the ranked field and election scope", async () => {
    const f = fixture();
    const cast = (preferences: string[]) =>
      castTerenaHumanAssemblyBallot(f.db, {
        electionId: f.electionId,
        characterId: f.voterId,
        preferences,
        now: NOW,
        currentTurn: 12,
      });
    expect(await cast([])).toMatchObject({ ok: false, status: 400 });
    expect(
      await cast([f.candidates[0]!.toHexString(), f.candidates[0]!.toHexString()])
    ).toMatchObject({ ok: false, status: 400 });
    expect(await cast([f.candidates[0]!.toHexString(), f.withdrawn.toHexString()])).toMatchObject({
      ok: false,
      status: 400,
    });
    expect(
      await cast([f.candidates[0]!.toHexString(), f.otherRaceCandidate.toHexString()])
    ).toMatchObject({ ok: false, status: 400 });
    expect(await cast(["not-an-object-id"])).toMatchObject({ ok: false, status: 400 });
    expect(
      await castTerenaHumanAssemblyBallot(f.db, {
        electionId: new ObjectId(),
        characterId: f.voterId,
        preferences: [f.candidates[0]!.toHexString()],
        now: NOW,
        currentTurn: 12,
      })
    ).toMatchObject({ ok: false, status: 404 });

    const presidential = fixture({ electionType: "president" });
    expect(
      await castTerenaHumanAssemblyBallot(presidential.db, {
        electionId: presidential.electionId,
        characterId: presidential.voterId,
        preferences: [presidential.candidates[0]!.toHexString()],
        now: NOW,
        currentTurn: 12,
      })
    ).toMatchObject({ ok: false, status: 400 });

    const special = fixture({ electionType: "special_terAssembly", totalSeats: 1 });
    expect(
      await castTerenaHumanAssemblyBallot(special.db, {
        electionId: special.electionId,
        characterId: special.voterId,
        preferences: [special.candidates[0]!.toHexString()],
        now: NOW,
        currentTurn: 12,
      })
    ).toMatchObject({ ok: true });
  });

  it("keeps stored human ballots intact and includes them at weight 1 in the PR-STV count", async () => {
    const f = fixture();
    const preferences = [f.candidates[1]!.toHexString(), f.candidates[0]!.toHexString()];
    expect(
      (
        await castTerenaHumanAssemblyBallot(f.db, {
          electionId: f.electionId,
          characterId: f.voterId,
          preferences,
          now: NOW,
          currentTurn: 12,
        })
      ).ok
    ).toBe(true);
    const residentBallots = [
      {
        preferences: f.candidates.map((id) => id.toHexString()),
        weight: 20,
      },
    ];
    const ids = f.candidates.map((id) => id.toHexString());
    const first = await mergeStoredTerenaHumanBallotsIntoCount(
      f.db,
      f.electionId,
      ids,
      residentBallots
    );
    expect(first.humanBallotsCounted).toBe(1);
    expect(first.ballots).toEqual(
      expect.arrayContaining([
        { preferences: ids, weight: 20 },
        { preferences, weight: 1 },
      ])
    );
    expect(countPrStv(ids, 2, first.ballots).totalBallots).toBe(21);
    const second = await mergeStoredTerenaHumanBallotsIntoCount(
      f.db,
      f.electionId,
      ids,
      residentBallots
    );
    expect(second).toEqual(first);
    const stored = await readTerenaHumanAssemblyBallot(f.db, f.electionId, f.voterId);
    expect(stored?.preferences).toEqual(preferences);
    expect(await f.db.collection("terenaAssemblyBallots").countDocuments()).toBe(1);
  });
});
