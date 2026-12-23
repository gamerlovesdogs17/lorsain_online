import { describe, it, expect, vi, beforeEach } from "vitest";
import { ObjectId } from "mongodb";
import type { Db } from "@/lib/mongodb";
import { createMockDb, type MockDb } from "@/lib/test-utils/mockDb";

vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn() }));

let db: MockDb;
beforeEach(async () => {
  vi.clearAllMocks();
  db = createMockDb();
  const { getDb } = await import("@/lib/mongodb");
  vi.mocked(getDb).mockResolvedValue(db as unknown as Db);
});

describe("GET /api/elections/active-president", () => {
  it("scopes the lookup to the ?country= param", async () => {
    const ngId = new ObjectId();
    db.collection("elections").findOne.mockImplementation(async (q: Record<string, unknown>) =>
      q.state === "NG" ? { _id: ngId, seatId: "NG-president" } : null
    );
    const { GET } = await import("./route");
    const res = await GET(new Request("http://t/api/elections/active-president?country=ng"));
    const body = await res.json();
    expect(body).toEqual({ id: ngId.toString(), seatId: "NG-president" });
  });

  it("finds the world's active presidential race when no country param is given", async () => {
    const terId = new ObjectId();
    db.collection("elections").findOne.mockImplementation(async (q: Record<string, unknown>) =>
      !("state" in q) ? { _id: terId, seatId: "TER-president" } : null
    );
    const { GET } = await import("./route");
    const res = await GET(new Request("http://t/api/elections/active-president"));
    const body = await res.json();
    expect(body).toEqual({ id: terId.toString(), seatId: "TER-president" });
    const query = db.collection("elections").findOne.mock.calls[0][0] as Record<string, unknown>;
    expect(query).not.toHaveProperty("state");
    expect(query.electionType).toEqual({ $in: ["president", "special_president"] });
  });

  it("returns null id when the country has no active/upcoming presidential race", async () => {
    // findOne defaults to null in the mock.
    const { GET } = await import("./route");
    const res = await GET(new Request("http://t/api/elections/active-president?country=ng"));
    const body = await res.json();
    expect(body).toEqual({ id: null, seatId: null });
  });
});
