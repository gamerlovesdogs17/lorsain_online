import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  changeAdministrator: vi.fn(),
  getDb: vi.fn(async () => ({})),
}));
vi.mock("@/lib/api/requireAdmin", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/mongodb", () => ({ getDb: mocks.getDb }));
vi.mock("@/lib/staff/adminRoleManagement", () => ({
  changeAdministrator: mocks.changeAdministrator,
  listAdministrators: vi.fn(async () => []),
  lookupAdminCandidates: vi.fn(async () => []),
}));

import { POST as grantAdmin } from "./grant/route";
import { POST as revokeAdmin } from "./revoke/route";

const denied = { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
const body = {
  userId: "507f1f77bcf86cd799439011",
  username: "target",
  email: "target@example.com",
  confirmation: "target",
};

function post(handler: typeof grantAdmin, payload: unknown = body) {
  return handler(
    new Request("http://localhost/api/admin/administrators", {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "content-type": "application/json" },
    })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.changeAdministrator.mockResolvedValue({
    status: 200,
    body: { success: true, username: "target" },
  });
});

describe.each([
  ["grant", grantAdmin, "grant"],
  ["revoke", revokeAdmin, "revoke"],
] as const)("administrator %s route", (_name, handler, action) => {
  it("is refused for non-admins and junior devs", async () => {
    mocks.requireAdmin.mockResolvedValue(denied);
    expect((await post(handler)).status).toBe(403);
    mocks.requireAdmin.mockResolvedValue({
      ok: true,
      admin: {
        userId: "507f1f77bcf86cd799439012",
        username: "jd",
        role: "junior_dev",
        isAdmin: false,
      },
    });
    expect((await post(handler)).status).toBe(403);
    mocks.requireAdmin.mockResolvedValue({
      ok: true,
      admin: {
        userId: "507f1f77bcf86cd799439012",
        username: "mod",
        role: "moderator",
        isAdmin: false,
      },
    });
    expect((await post(handler)).status).toBe(403);
    expect(mocks.changeAdministrator).not.toHaveBeenCalled();
  });

  it("validates the body and forwards the acting administrator", async () => {
    mocks.requireAdmin.mockResolvedValue({
      ok: true,
      admin: {
        userId: "507f1f77bcf86cd799439012",
        username: "boss",
        role: "admin",
        isAdmin: true,
      },
    });
    expect((await post(handler, { ...body, email: "not-an-email" })).status).toBe(400);
    expect(mocks.changeAdministrator).not.toHaveBeenCalled();
    const res = await post(handler);
    expect(res.status).toBe(200);
    expect(mocks.changeAdministrator).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        actor: {
          userId: "507f1f77bcf86cd799439012",
          username: "boss",
          role: "admin",
          isAdmin: true,
        },
        action,
        userId: body.userId,
        username: body.username,
        email: body.email,
        confirmation: body.confirmation,
      })
    );
  });
});
