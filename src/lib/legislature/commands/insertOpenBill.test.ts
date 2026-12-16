import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import type { Bill } from "@/lib/db/types/legislation";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { insertOpenBill } from "./insertOpenBill";

vi.mock("@/lib/turn/billLifecycle/lifecycleHelpers", () => ({
  buildBillVoteOpenNotifications: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/notifications", () => ({ createNotifications: vi.fn() }));
vi.mock("@/lib/countries/runtimeOffices", () => ({
  loadRuntimeCountryOffices: vi.fn().mockResolvedValue({
    config: { legislature: { lowerChamber: { key: "house", seats: 435, elected: true } } },
    lowerOfficeType: "house",
  }),
}));

describe("native bill insertion with a Speaker agenda", () => {
  function bill(countryId: Bill["countryId"]) {
    return {
      _id: new ObjectId(),
      countryId,
      status: "active",
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      votingStartedAt: new Date(0),
      votingEndsAt: new Date(1),
      votingEndsOnTurn: 1,
    } as Bill;
  }
  it("queues NPC and system filings before their native voting window starts", async () => {
    const { db } = createTransactionalMemoryDb();
    const proposal = bill("TER");
    await insertOpenBill(db, proposal);
    const stored = await db.collection("bills").findOne({ _id: proposal._id });
    expect(stored).toMatchObject({ status: "proposed", floorLeadershipGate: true });
    expect(stored).not.toHaveProperty("votingStartedAt");
    expect(stored).not.toHaveProperty("votingEndsAt");
    expect(stored).not.toHaveProperty("votingEndsOnTurn");
    expect(proposal.status).toBe("active");
  });
  it("preserves the native explicit immediate-enactment path", async () => {
    const { db } = createTransactionalMemoryDb();
    const proposal = bill("TER");
    await insertOpenBill(db, proposal, { immediatelyEnacted: true });
    expect(await db.collection("bills").findOne({ _id: proposal._id })).toMatchObject({
      status: "active",
      votingEndsOnTurn: 1,
    });
  });
  it("leaves upstream country filings on their existing lifecycle", async () => {
    const { db } = createTransactionalMemoryDb();
    const proposal = { ...bill("US"), currentChamber: "house", originChamber: "house" };
    await insertOpenBill(db, proposal);
    expect(await db.collection("bills").findOne({ _id: proposal._id })).toMatchObject({
      status: "active",
      votingEndsOnTurn: 1,
    });
  });
});
