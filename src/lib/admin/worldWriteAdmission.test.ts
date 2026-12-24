import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withWorldResetAdmission } from "./resetAdmission";
import {
  isAuthMutationPath,
  isWorldWriteMethod,
  loadWorldWriteSnapshot,
  worldWriteNeedsAdmin,
  worldWriteRefusal,
  type WorldWriteSnapshot,
} from "./worldWriteAdmission";

function snapshot(overrides: Partial<WorldWriteSnapshot> = {}): WorldWriteSnapshot {
  return { resetAdmissionId: null, processingKind: null, maintenanceMode: "off", ...overrides };
}

const REPRESENTATIVE_WRITES = [
  ["political action", "/api/actions", "POST"],
  ["legislation", "/api/legislation/bills", "POST"],
  ["financial command", "/api/bonds/abc/buyback", "POST"],
  ["account settings", "/api/settings/profile", "PATCH"],
  ["auth login", "/api/auth/login", "POST"],
  ["administrative write", "/api/admin/users/ban", "POST"],
  ["page server action", "/assembly/legislation", "POST"],
] as const;

describe("world write admission decisions", () => {
  it("recognises mutating methods and auth prefixes", () => {
    expect(isWorldWriteMethod("GET")).toBe(false);
    expect(isWorldWriteMethod("HEAD")).toBe(false);
    expect(isWorldWriteMethod("OPTIONS")).toBe(false);
    expect(isWorldWriteMethod("POST")).toBe(true);
    expect(isWorldWriteMethod("PATCH")).toBe(true);
    expect(isWorldWriteMethod("PUT")).toBe(true);
    expect(isWorldWriteMethod("DELETE")).toBe(true);
    expect(isAuthMutationPath("/api/auth/login")).toBe(true);
    expect(isAuthMutationPath("/api/authority")).toBe(false);
  });

  it("refuses every representative write while reset admission is held", () => {
    const held = snapshot({ resetAdmissionId: "claim-1" });
    for (const [, pathname, method] of REPRESENTATIVE_WRITES) {
      expect(
        worldWriteRefusal({ method, pathname, snapshot: held, isAdmin: true, singleplayer: false })
      ).toMatchObject({ status: 409, code: "world_reset_in_progress" });
    }
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      expect(
        worldWriteRefusal({
          method,
          pathname: "/api/actions",
          snapshot: held,
          isAdmin: false,
          singleplayer: false,
        })
      ).toBeNull();
    }
  });

  it("allows all writes when no maintenance marker is active", () => {
    for (const [, pathname, method] of REPRESENTATIVE_WRITES) {
      expect(
        worldWriteRefusal({
          method,
          pathname,
          snapshot: snapshot(),
          isAdmin: false,
          singleplayer: false,
        })
      ).toBeNull();
    }
  });

  it("blocks player writes during full maintenance but keeps login and admin authority", () => {
    const sealed = snapshot({ maintenanceMode: "full" });
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/actions",
        snapshot: sealed,
        isAdmin: false,
        singleplayer: false,
      })
    ).toMatchObject({ status: 409, code: "maintenance_in_progress" });
    expect(
      worldWriteRefusal({
        method: "PATCH",
        pathname: "/api/settings/profile",
        snapshot: sealed,
        isAdmin: false,
        singleplayer: false,
      })
    ).toMatchObject({ code: "maintenance_in_progress" });
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/assembly/legislation",
        snapshot: sealed,
        isAdmin: false,
        singleplayer: false,
      })
    ).toMatchObject({ code: "maintenance_in_progress" });
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/auth/login",
        snapshot: sealed,
        isAdmin: false,
        singleplayer: false,
      })
    ).toBeNull();
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/admin/users/ban",
        snapshot: sealed,
        isAdmin: false,
        singleplayer: false,
      })
    ).toBeNull();
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/actions",
        snapshot: sealed,
        isAdmin: true,
        singleplayer: false,
      })
    ).toBeNull();
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/settings/profile",
        snapshot: sealed,
        isAdmin: true,
        singleplayer: false,
      })
    ).toBeNull();
  });

  it("allows ordinary writes in partial maintenance", () => {
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/actions",
        snapshot: snapshot({ maintenanceMode: "partial" }),
        isAdmin: false,
        singleplayer: false,
      })
    ).toBeNull();
  });

  it("seals destructive economy maintenance without blocking auth recovery", () => {
    const sealed = snapshot({ processingKind: "stockTaxMigration" });
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/actions",
        snapshot: sealed,
        isAdmin: false,
        singleplayer: false,
      })
    ).toMatchObject({ code: "maintenance_in_progress" });
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/auth/login",
        snapshot: sealed,
        isAdmin: false,
        singleplayer: false,
      })
    ).toBeNull();
    expect(worldWriteNeedsAdmin(sealed, "/api/actions")).toBe(true);
    expect(worldWriteNeedsAdmin(sealed, "/api/auth/login")).toBe(false);
    expect(worldWriteNeedsAdmin(snapshot({ resetAdmissionId: "claim" }), "/api/actions")).toBe(
      false
    );
  });

  it("skips every rule in singleplayer", () => {
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/actions",
        snapshot: snapshot({ resetAdmissionId: "claim", maintenanceMode: "full" }),
        isAdmin: false,
        singleplayer: true,
      })
    ).toBeNull();
  });
});

describe("world write snapshot loader", () => {
  it("reads reset admission and maintenance markers from the live database", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    memory.seed("gameState", [
      {
        _id: "current",
        resetAdmissionId: null,
        processingKind: null,
      },
    ]);
    memory.seed("gameConfig", [{ _id: "default", maintenanceMode: "off" }]);
    expect(await loadWorldWriteSnapshot(db)).toEqual({
      resetAdmissionId: null,
      processingKind: null,
      maintenanceMode: "off",
    });

    memory.collection("gameConfig").docs[0].maintenanceMode = "full";
    memory.collection("gameState").docs[0].processingKind = "economyReset";
    expect(await loadWorldWriteSnapshot(db)).toEqual({
      resetAdmissionId: null,
      processingKind: "economyReset",
      maintenanceMode: "full",
    });
  });

  it("reads the claim written by withWorldResetAdmission and clears after release", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    memory.seed("gameState", [{ _id: "current", isActive: true, isProcessing: false }]);
    memory.seed("gameConfig", [{ _id: "default", maintenanceMode: "off" }]);
    await withWorldResetAdmission(
      db,
      async () => {
        const held = await loadWorldWriteSnapshot(db);
        expect(held.resetAdmissionId).toEqual(expect.any(String));
        for (const [, pathname, method] of REPRESENTATIVE_WRITES) {
          expect(
            worldWriteRefusal({
              method,
              pathname,
              snapshot: held,
              isAdmin: true,
              singleplayer: false,
            })
          ).toMatchObject({ code: "world_reset_in_progress" });
        }
      },
      undefined,
      undefined,
      { touchState: false }
    );
    expect((await loadWorldWriteSnapshot(db)).resetAdmissionId).toBeNull();
    expect(
      worldWriteRefusal({
        method: "POST",
        pathname: "/api/actions",
        snapshot: await loadWorldWriteSnapshot(db),
        isAdmin: false,
        singleplayer: false,
      })
    ).toBeNull();
  });

  it("maps a legacy boolean maintenance flag to full and treats missing documents as open", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    memory.seed("gameConfig", [{ _id: "default", maintenanceMode: true }]);
    expect((await loadWorldWriteSnapshot(db)).maintenanceMode).toBe("full");
    memory.collection("gameConfig").docs.length = 0;
    expect((await loadWorldWriteSnapshot(db)).maintenanceMode).toBe("off");
  });
});
