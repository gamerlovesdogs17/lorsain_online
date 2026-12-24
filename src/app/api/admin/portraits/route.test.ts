import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getDb: vi.fn(async () => ({})),
  createAdminLog: vi.fn(async () => undefined),
  reconcile: vi.fn(),
  replace: vi.fn(),
  repair: vi.fn(),
  diagnose: vi.fn(async () => ({ totalActiveNpps: 1, missing: 0 })),
  catalogue: vi.fn(() => ({
    version: "t",
    status: "approved",
    licensingPolicy: "policy",
    illustrativeLikenessNotice: "notice",
    entries: [],
  })),
}));
vi.mock("@/lib/api/requireAdmin", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/mongodb", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/adminLog", () => ({ createAdminLog: mocks.createAdminLog }));
vi.mock("@/lib/db/repositories/npps", () => ({ nppsCollection: vi.fn(() => ({})) }));
vi.mock("@/lib/countries/ter/portraits/catalogue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/countries/ter/portraits/catalogue")>();
  return {
    ...actual,
    approvedTerenaPhotographicPortraits: vi.fn(() => []),
  };
});
vi.mock("@/lib/countries/ter/portraits/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/countries/ter/portraits/service")>();
  return {
    ...actual,
    bundledTerenaPhotographicCatalogue: mocks.catalogue,
    diagnoseTerenaPortraitCoverage: mocks.diagnose,
    reconcileTerenaLeadershipPortraits: mocks.reconcile,
    repairTerenaPortraits: mocks.repair,
    replaceTerenaPortrait: mocks.replace,
  };
});

import { GET, POST } from "./route";

const denied = { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
const admin = {
  ok: true,
  admin: {
    userId: "507f1f77bcf86cd799439012",
    username: "owneradmin",
    role: "admin",
    isAdmin: true,
  },
};

function post(payload: unknown) {
  return POST(
    new Request("http://localhost/api/admin/portraits", {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "content-type": "application/json" },
    })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reconcile.mockResolvedValue({ holders: 2, missingBefore: 1, assigned: 1, wouldAssign: 1 });
  mocks.replace.mockResolvedValue({
    ok: true,
    avatarUrl: "/portraits/terena-photo/TER-P-0001.webp",
  });
  mocks.repair.mockResolvedValue({ missing: { assigned: 1 }, illustrated: { assigned: 0 } });
});

describe("admin portrait routes", () => {
  it("refuses coverage reads without an administrator session", async () => {
    mocks.requireAdmin.mockResolvedValue(denied);
    const response = await GET(new Request("http://localhost/api/admin/portraits"));
    expect(response.status).toBe(403);
  });

  it("refuses portrait management for non-admin staff", async () => {
    mocks.requireAdmin.mockResolvedValue(denied);
    expect((await post({ action: "reconcile-leadership" })).status).toBe(403);
    mocks.requireAdmin.mockResolvedValue({
      ok: true,
      admin: {
        userId: "507f1f77bcf86cd799439013",
        username: "mod",
        role: "moderator",
        isAdmin: false,
      },
    });
    expect((await post({ action: "reconcile-leadership" })).status).toBe(403);
  });

  it("validates replacement input before touching portraits", async () => {
    mocks.requireAdmin.mockResolvedValue(admin);
    expect((await post({ action: "replace", nppId: "bad" })).status).toBe(400);
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("reconciles leadership portraits and records an audit log", async () => {
    mocks.requireAdmin.mockResolvedValue(admin);
    const response = await post({ action: "reconcile-leadership" });
    expect(response.status).toBe(200);
    expect(mocks.reconcile).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ catalogue: expect.anything() })
    );
    expect(mocks.createAdminLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "terena_portrait_manage", username: "owneradmin" }),
      {}
    );
  });

  it("previews repair without writing or auditing and keeps ordinary NPCs excluded by default", async () => {
    mocks.requireAdmin.mockResolvedValue(admin);
    const response = await post({ action: "preview-repair", replaceIllustrated: true });
    expect(response.status).toBe(200);
    expect(mocks.repair).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        dryRun: true,
        replaceIllustrated: true,
        includeOrdinary: false,
      })
    );
    expect(mocks.createAdminLog).not.toHaveBeenCalled();
    const explicit = await post({
      action: "repair",
      replaceIllustrated: false,
      includeOrdinary: true,
    });
    expect(explicit.status).toBe(200);
    expect(mocks.repair).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ dryRun: false, includeOrdinary: true })
    );
  });

  it("replaces one portrait and records the provenance action", async () => {
    mocks.requireAdmin.mockResolvedValue(admin);
    const response = await post({
      action: "replace",
      nppId: "507f1f77bcf86cd799439011",
      portraitId: "TER-P-0001",
    });
    expect(response.status).toBe(200);
    expect(mocks.replace).toHaveBeenCalled();
    expect(mocks.createAdminLog).toHaveBeenCalled();
  });
});
