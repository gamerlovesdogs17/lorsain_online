import { afterEach, describe, expect, it, vi } from "vitest";

const mockGetDb = vi.hoisted(() => vi.fn());
const mockGetAuthUserFromToken = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("@/lib/mongodb", () => ({ getDb: mockGetDb }));
vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, getAuthUserFromToken: mockGetAuthUserFromToken };
});
vi.mock("@/lib/publicViewing", () => ({
  getCachedPublicViewingMode: async () => true,
  isPublicApiReadBypassPath: () => false,
}));

import { NextRequest } from "next/server";
import { proxy } from "./proxy";
import { AUTH_COOKIE_NAME } from "@/lib/authCookieName";

interface FakeWorld {
  resetAdmissionId: string | null;
  processingKind: string | null;
  maintenanceMode: "off" | "partial" | "full";
}

let world: FakeWorld;

function installWorld(overrides: Partial<FakeWorld> = {}) {
  world = {
    resetAdmissionId: null,
    processingKind: null,
    maintenanceMode: "off",
    ...overrides,
  };
  mockGetDb.mockResolvedValue({
    collection: (name: string) => ({
      findOne: async (filter: { _id?: string }) => {
        if (name === "gameState" && filter._id === "current") {
          return {
            _id: "current",
            resetAdmissionId: world.resetAdmissionId,
            processingKind: world.processingKind,
          };
        }
        if (name === "gameConfig" && filter._id === "default") {
          return { _id: "default", maintenanceMode: world.maintenanceMode };
        }
        return null;
      },
    }),
  });
}

const admin = { userId: "admin", username: "admin", email: "a@test", role: "admin", isAdmin: true };
const player = { userId: "player", username: "p", email: "p@test", role: "player", isAdmin: false };

function request(path: string, method = "POST", token?: string): NextRequest {
  const req = new NextRequest(new URL(`https://ahousedividedgame.com${path}`), {
    method,
    headers: new Headers({ host: "ahousedividedgame.com" }),
  });
  if (token) req.cookies.set(AUTH_COOKIE_NAME, token);
  return req;
}

function passedThrough(res: Response): boolean {
  return res.headers.get("x-middleware-next") === "1";
}

afterEach(() => {
  mockGetDb.mockReset();
  mockGetAuthUserFromToken.mockReset();
});

describe("proxy world write gate", () => {
  it("refuses political, legislative, financial, account, auth, admin and server-action writes during reset admission", async () => {
    installWorld({ resetAdmissionId: "claim-1" });
    const paths: Array<[string, string]> = [
      ["/api/actions", "POST"],
      ["/api/legislation/bills", "POST"],
      ["/api/bonds/abc/buyback", "POST"],
      ["/api/settings/profile", "PATCH"],
      ["/api/auth/login", "POST"],
      ["/api/admin/users/ban", "POST"],
      ["/assembly/legislation", "POST"],
    ];
    for (const [path, method] of paths) {
      const res = await proxy(request(path, method, "player"));
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ code: "world_reset_in_progress" });
    }
    expect(passedThrough(await proxy(request("/api/actions", "GET")))).toBe(true);
  });

  it("passes writes again after the reset claim clears", async () => {
    installWorld({ resetAdmissionId: null });
    const res = await proxy(request("/api/actions", "POST"));
    expect(passedThrough(res)).toBe(true);
  });

  it("blocks players during full maintenance while login and admins still work", async () => {
    installWorld({ maintenanceMode: "full" });
    mockGetAuthUserFromToken.mockImplementation(async (token: string) =>
      token === "admin" ? admin : token === "player" ? player : null
    );
    const blocked = await proxy(request("/api/actions", "POST", "player"));
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ code: "maintenance_in_progress" });

    expect(passedThrough(await proxy(request("/api/auth/login", "POST")))).toBe(true);

    expect(passedThrough(await proxy(request("/api/admin/users/ban", "POST")))).toBe(true);

    expect(passedThrough(await proxy(request("/api/settings/profile", "PATCH", "admin")))).toBe(
      true
    );
  });

  it("allows ordinary writes in partial maintenance", async () => {
    installWorld({ maintenanceMode: "partial" });
    expect(passedThrough(await proxy(request("/api/actions", "POST")))).toBe(true);
  });

  it("seals destructive economy maintenance against players but not auth", async () => {
    installWorld({ processingKind: "economyReset" });
    mockGetAuthUserFromToken.mockResolvedValue(null);
    expect((await proxy(request("/api/actions", "POST"))).status).toBe(409);
    expect(passedThrough(await proxy(request("/api/auth/login", "POST")))).toBe(true);
  });

  it("fails closed with 503 when the admission state cannot be read", async () => {
    mockGetDb.mockRejectedValue(new Error("db down"));
    const res = await proxy(request("/api/actions", "POST"));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "world_state_unavailable" });
  });
});
