import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { recordOnboardingVisit, recordReadWireVisit } from "./trackVisit";

function characterDoc(overrides: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(),
    userId: new ObjectId(),
    name: "Test Citizen",
    onboarding: {},
    ...overrides,
  };
}

describe("recordOnboardingVisit", () => {
  it("records the first visit and leaves an existing timestamp alone", async () => {
    const db = createInMemoryDb();
    const character = characterDoc();
    await charactersCollection(db as never).insertOne(character as never);
    const first = new Date("2031-01-01T00:00:00Z");
    expect(await recordOnboardingVisit(db as never, character as never, "read-wire", first)).toBe(
      true
    );
    const stored = await charactersCollection(db as never).findOne({ _id: character._id });
    expect(stored?.onboarding?.steps?.["read-wire"]).toEqual(first);

    const second = new Date("2031-01-02T00:00:00Z");
    expect(await recordOnboardingVisit(db as never, stored as never, "read-wire", second)).toBe(
      false
    );
    const unchanged = await charactersCollection(db as never).findOne({ _id: character._id });
    expect(unchanged?.onboarding?.steps?.["read-wire"]).toEqual(first);
  });

  it("records read-wire for the active character behind a user id", async () => {
    const db = createInMemoryDb();
    const character = characterDoc();
    await charactersCollection(db as never).insertOne(character as never);
    await db
      .collection("users")
      .insertOne({ _id: character.userId, activeCharacterId: character._id });
    expect(await recordReadWireVisit(db as never, character.userId.toHexString())).toBe(true);
    const stored = await charactersCollection(db as never).findOne({ _id: character._id });
    expect(stored?.onboarding?.steps?.["read-wire"]).toBeInstanceOf(Date);
  });

  it("skips dismissed checklists", async () => {
    const db = createInMemoryDb();
    const character = characterDoc({ onboardingDismissed: true });
    await charactersCollection(db as never).insertOne(character as never);
    expect(await recordOnboardingVisit(db as never, character as never, "read-wire")).toBe(false);
    const stored = await charactersCollection(db as never).findOne({ _id: character._id });
    expect(stored?.onboarding?.steps).toBeUndefined();
  });
});
