import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getDb: vi.fn(async () => ({ databaseName: "lorsain-2-dev-terena-test" })),
  inspect: vi.fn(),
  backup: vi.fn(),
  reset: vi.fn(),
}));
vi.mock("@/lib/api/requireAdmin", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/mongodb", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/admin/terenaNativeReset", () => ({
  inspectTerenaWorld: mocks.inspect,
  createTerenaResetBackup: mocks.backup,
  resetTerenaNativeWorld: mocks.reset,
}));

import { GET } from "./route";
import { POST as backupPost } from "./backup/route";
import { POST as resetPost } from "./reset/route";

const admin = {
  ok: true,
  admin: { userId: "507f1f77bcf86cd799439012", username: "boss", role: "admin", isAdmin: true },
};
const denied = { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };

function resetRequest(body: unknown) {
  return new Request("http://localhost/api/admin/terena-world/reset", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.inspect.mockResolvedValue({ databaseName: "lorsain-2-dev-terena-test" });
  mocks.backup.mockResolvedValue({ backupId: "terena-1", verified: true });
  mocks.reset.mockResolvedValue({ status: 200, body: { success: true } });
});

describe("terena world admin routes", () => {
  it("serves the preview to admins and junior devs through the audit guard", async () => {
    mocks.requireAdmin.mockResolvedValue(denied);
    expect((await GET()).status).toBe(403);
    mocks.requireAdmin.mockResolvedValue({
      ok: true,
      admin: { username: "jd", role: "junior_dev", isAdmin: false },
    });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ databaseName: "lorsain-2-dev-terena-test" });
  });

  it("refuses backup and reset for moderators and junior devs", async () => {
    for (const principal of [
      { username: "mod", role: "moderator", isAdmin: false },
      { username: "jd", role: "junior_dev", isAdmin: false },
    ]) {
      mocks.requireAdmin.mockResolvedValue({ ok: true, admin: principal });
      expect((await backupPost()).status).toBe(403);
      const reset = await resetPost(
        resetRequest({
          confirmation: "RESET TERENA",
          backupId: "terena-1",
          retainPlayerAccounts: true,
        })
      );
      expect(reset.status).toBe(403);
    }
    expect(mocks.backup).not.toHaveBeenCalled();
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it("validates reset input and forwards the administrator", async () => {
    mocks.requireAdmin.mockResolvedValue(admin);
    expect(
      (await resetPost(resetRequest({ confirmation: "RESET TERENA", backupId: "terena-1" }))).status
    ).toBe(400);
    expect(mocks.reset).not.toHaveBeenCalled();
    const res = await resetPost(
      resetRequest({
        confirmation: "RESET TERENA",
        backupId: "terena-1",
        retainPlayerAccounts: false,
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.reset).toHaveBeenCalledWith(expect.anything(), {
      adminUsername: "boss",
      retainPlayerAccounts: false,
      confirmation: "RESET TERENA",
      backupId: "terena-1",
    });
    mocks.reset.mockResolvedValue({ status: 409, body: { error: "Create a backup first." } });
    const refused = await resetPost(
      resetRequest({
        confirmation: "RESET TERENA",
        backupId: "terena-1",
        retainPlayerAccounts: true,
      })
    );
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: "Create a backup first." });
  });

  it("creates a backup for an administrator", async () => {
    mocks.requireAdmin.mockResolvedValue(admin);
    const res = await backupPost();
    expect(res.status).toBe(200);
    expect(mocks.backup).toHaveBeenCalledWith(expect.anything(), "boss");
  });
});
