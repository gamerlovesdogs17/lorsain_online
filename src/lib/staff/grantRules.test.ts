import { describe, expect, it } from "vitest";
import {
  adminConfirmationMatches,
  planAdminGrant,
  planAdminRevoke,
  planGrant,
  planRevoke,
} from "./grantRules";

describe("planGrant", () => {
  it("allows a plain player to receive either role", () => {
    expect(planGrant({ role: "player" }, "moderator")).toEqual({ ok: true });
    expect(planGrant({ role: "player" }, "junior_dev")).toEqual({ ok: true });
  });

  it("refuses admins, including flag-only admins", () => {
    expect(planGrant({ role: "admin" }, "junior_dev").ok).toBe(false);
    expect(planGrant({ role: "player", isAdmin: true }, "moderator").ok).toBe(false);
  });

  it("refuses a repeat grant and a second staff role", () => {
    expect(planGrant({ role: "moderator" }, "moderator").ok).toBe(false);
    expect(planGrant({ role: "moderator" }, "junior_dev").ok).toBe(false);
    expect(planGrant({ role: "junior_dev" }, "moderator").ok).toBe(false);
  });
});

describe("planRevoke", () => {
  it("removes only the exact role", () => {
    expect(planRevoke({ role: "junior_dev" }, "junior_dev")).toEqual({ ok: true });
    expect(planRevoke({ role: "moderator" }, "junior_dev").ok).toBe(false);
    expect(planRevoke({ role: "player" }, "moderator").ok).toBe(false);
  });
});

describe("administrator role rules", () => {
  it("grants admin to non-admin accounts only", () => {
    expect(planAdminGrant({ role: "player" })).toEqual({ ok: true });
    expect(planAdminGrant({ role: "moderator" }).ok).toBe(true);
    expect(planAdminGrant({ role: "admin" }).ok).toBe(false);
    expect(planAdminGrant({ role: "player", isAdmin: true }).ok).toBe(false);
  });

  it("revokes admin while another usable admin remains", () => {
    expect(planAdminRevoke({ role: "admin" }, 1)).toEqual({ ok: true });
    expect(planAdminRevoke({ role: "player", isAdmin: true }, 2)).toEqual({ ok: true });
    const lastAdmin = planAdminRevoke({ role: "admin" }, 0);
    expect(lastAdmin.ok).toBe(false);
    if (!lastAdmin.ok) expect(lastAdmin.status).toBe(409);
    expect(planAdminRevoke({ role: "moderator" }, 3).ok).toBe(false);
  });

  it("requires the exact username as confirmation", () => {
    expect(adminConfirmationMatches({ username: "target" }, " target ")).toBe(true);
    expect(adminConfirmationMatches({ username: "target" }, "Target")).toBe(false);
    expect(adminConfirmationMatches({ username: "target" }, "")).toBe(false);
  });
});
