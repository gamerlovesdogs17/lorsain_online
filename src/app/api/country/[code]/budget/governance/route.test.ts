import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  getDb: vi.fn(),
  load: vi.fn(),
  file: vi.fn(),
  authorize: vi.fn(),
  pay: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock("@/lib/api/requireAuth", () => ({ requireHumanSessionWithCharacter: mocks.auth }));
vi.mock("@/lib/mongodb", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/auth", () => ({ getAuthUserWithCharacter: async () => null }));
vi.mock("@/lib/countries/ter/budgetGovernanceService", () => ({
  loadTerenaBudgetGovernance: mocks.load,
  fileTerenaBudgetMeasure: mocks.file,
  authorizeTerenaProcurement: mocks.authorize,
  payTerenaProcurement: mocks.pay,
  cancelTerenaProcurement: mocks.cancel,
}));

const character = {
  _id: { toString: () => "character-id" },
  name: "Minister Toma Vale",
};

function get(code: string) {
  return GET(new Request(`http://localhost/api/country/${code}/budget/governance`), {
    params: Promise.resolve({ code }),
  });
}

function post(code: string, body: unknown) {
  return POST(
    new Request(`http://localhost/api/country/${code}/budget/governance`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ code }) }
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getDb.mockResolvedValue({});
  mocks.auth.mockResolvedValue({
    ok: true,
    user: { userId: "user-id", isAdmin: false, character },
  });
  mocks.load.mockResolvedValue({ turn: 26, rows: [], totals: {} });
  mocks.authorize.mockResolvedValue({ status: 201, body: { order: { orderId: "abc" } } });
});

describe("Terena budget governance route", () => {
  it("serves the public budget view only for Terena", async () => {
    const ok = await get("ter");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("private");
    expect(mocks.load).toHaveBeenCalledWith({}, null);
    expect((await get("us")).status).toBe(404);
    mocks.load.mockResolvedValueOnce(null);
    expect((await get("ter")).status).toBe(404);
  });

  it("requires an authenticated character for actions", async () => {
    mocks.auth.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
    });
    const response = await post("ter", {
      action: "authorize_procurement",
      purpose: "healthcare",
      title: "Clinic supplies",
      amount: 100,
      counterparty: { kind: "background" },
    });
    expect(response.status).toBe(401);
    expect(mocks.authorize).not.toHaveBeenCalled();
  });

  it("validates request bodies before calling the service", async () => {
    const response = await post("ter", {
      action: "file_bill",
      kind: "amendment",
      lines: [{ purpose: "healthcare", percent: 120 }],
    });
    expect(response.status).toBe(400);
    expect(mocks.file).not.toHaveBeenCalled();
    const badAction = await post("ter", { action: "wire_money" });
    expect(badAction.status).toBe(400);
    expect(mocks.file).not.toHaveBeenCalled();
  });

  it("passes a valid procurement order to the service with the signed-in character", async () => {
    const response = await post("ter", {
      action: "authorize_procurement",
      purpose: "healthcare",
      title: "Clinic supplies",
      amount: 100,
      counterparty: { kind: "publicBuyer", accountId: "public-buyer:TER" },
    });
    expect(response.status).toBe(201);
    expect(mocks.authorize).toHaveBeenCalledWith(
      {},
      character,
      expect.objectContaining({
        purpose: "healthcare",
        title: "Clinic supplies",
        amount: 100,
        counterparty: { kind: "publicBuyer", accountId: "public-buyer:TER" },
      })
    );
  });
});
