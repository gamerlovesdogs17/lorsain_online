import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";

vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn() }));
vi.mock("@/lib/api/requireAuth", () => ({ requireBasicAuth: vi.fn() }));
vi.mock("@/lib/api/corporations/resolveQuery", () => ({ resolveCorporation: vi.fn() }));
vi.mock("@/lib/api/rateLimit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ ok: true }),
  rateLimitResponse: vi.fn(),
}));
vi.mock("@/lib/api/requireCorporationActions", () => ({
  requireCorporationActionsEnabled: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/api/withAtomicEconomicCommand", () => ({
  withAtomicEconomicCommand: (_db: unknown, work: (db: never) => Promise<Response>) =>
    work({} as never),
}));
vi.mock("@/lib/turn/currentTurn", () => ({ getCurrentTurn: vi.fn().mockResolvedValue(42) }));
vi.mock("@/lib/corporations/ceoActor", () => ({ isCeoActor: vi.fn().mockReturnValue(true) }));
vi.mock("@/lib/db/repositories/corporationVotes", () => ({
  corporationVotesCollection: vi.fn(() => ({ findOne: vi.fn().mockResolvedValue(null) })),
}));
vi.mock("@/lib/corporations/insolvency/host", () => ({
  loadCorporateWorkoutView: vi.fn(),
  restructureCorporation: vi.fn(),
  liquidateCorporation: vi.fn(),
}));

import { POST, GET } from "./route";
import { getDb } from "@/lib/mongodb";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { resolveCorporation } from "@/lib/api/corporations/resolveQuery";
import { isCeoActor } from "@/lib/corporations/ceoActor";
import {
  liquidateCorporation,
  loadCorporateWorkoutView,
  restructureCorporation,
} from "@/lib/corporations/insolvency/host";
import { corporationVotesCollection } from "@/lib/db/repositories/corporationVotes";

const CORP_ID = new ObjectId();

function setup(overrides: Record<string, unknown> = {}) {
  const corporation = {
    _id: CORP_ID,
    name: "Distressed Motors",
    ceoType: "character",
    ceoId: new ObjectId(),
    isPrivate: true,
    shareholders: [],
    ...overrides,
  };
  vi.mocked(getDb).mockResolvedValue({} as never);
  vi.mocked(requireBasicAuth).mockResolvedValue({
    ok: true,
    user: { userId: "user-1", activeCharacterId: "char-1" },
  } as never);
  vi.mocked(resolveCorporation).mockResolvedValue({
    ok: true,
    corporation,
  } as never);
  return corporation;
}

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/corporations/1/workout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: "1" }) }
  );
}

beforeEach(() => vi.clearAllMocks());

describe("corporation workout route", () => {
  it("refuses a non-CEO before starting a workout", async () => {
    setup();
    vi.mocked(isCeoActor).mockReturnValue(false);
    const response = await post({ action: "restructure" });
    expect(response.status).toBe(403);
    expect(restructureCorporation).not.toHaveBeenCalled();
  });

  it("starts a CEO restructuring through the API source", async () => {
    setup();
    vi.mocked(isCeoActor).mockReturnValue(true);
    vi.mocked(restructureCorporation).mockResolvedValue({
      ok: true,
      corporationId: CORP_ID.toString(),
      stage: "restructuring",
      legalForgivenessAnchor: 500,
      plan: {
        planId: "plan",
        startedTurn: 42,
        recoveryTurnsRequired: 12,
        cleanTurns: 0,
        haircutPercent: 40,
        legalForgivenessAnchor: 500,
        bankAccountingWriteOffAnchor: 100,
        supplierClaimReductionAnchor: 400,
        bankRebookedAnchor: 0,
        totalRecoveredAnchor: 0,
        claims: [],
      },
    });
    const response = await post({ action: "restructure" });
    expect(response.status).toBe(200);
    expect(restructureCorporation).toHaveBeenCalledWith(
      {},
      CORP_ID,
      42,
      expect.objectContaining({ source: "api" })
    );
  });

  it("requires a passed shareholder vote for public corporation liquidation", async () => {
    setup({ isPrivate: false, shareholders: [{ characterId: new ObjectId(), shares: 60 }] });
    vi.mocked(isCeoActor).mockReturnValue(true);
    const response = await post({ action: "liquidate" });
    expect(response.status).toBe(403);
    expect(liquidateCorporation).not.toHaveBeenCalled();
    expect(corporationVotesCollection).toHaveBeenCalled();
  });

  it("returns the workout view with viewer authority", async () => {
    setup();
    vi.mocked(isCeoActor).mockReturnValue(true);
    vi.mocked(loadCorporateWorkoutView).mockResolvedValue({
      corporationId: CORP_ID.toString(),
      name: "Distressed Motors",
      ownerKind: "player",
      assessment: {},
      workout: null,
      recoveryTurnsRequired: 12,
    } as never);
    const response = await GET(new Request("http://localhost/x"), {
      params: Promise.resolve({ id: "1" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ viewerIsCeo: true, name: "Distressed Motors" });
  });
});
