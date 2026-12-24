import { describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withWorldMutationRoute } from "./withWorldMutationCustody";
import {
  acquireWorldMaintenanceLease,
  releaseWorldMaintenanceLease,
  withWorldMutationCustody,
  WorldMaintenanceBusyError,
} from "@/lib/admin/worldMaintenanceCustody";

const fixture = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof createTransactionalMemoryDb>["db"],
}));

vi.mock("@/lib/mongodb", () => ({
  getDb: vi.fn(async () => {
    const { admitWorldMutation } = await import("@/lib/admin/worldMaintenanceCustody");
    await admitWorldMutation(fixture.db);
    return fixture.db;
  }),
}));
vi.mock("@/lib/api/requireAuth", () => ({
  requireBasicAuth: vi.fn(async () => ({
    ok: true,
    user: { userId: "64b000000000000000000001", isAdmin: false },
  })),
  requireAuthWithCharacter: vi.fn(async () => ({
    ok: true,
    user: {
      userId: "64b000000000000000000001",
      isAdmin: false,
      hasCharacter: true,
      character: { _id: new ObjectId("64b000000000000000000002") },
    },
  })),
  requireAdmin: vi.fn(async () => ({
    ok: true,
    admin: { username: "custody-admin", isAdmin: true },
  })),
}));
vi.mock("@/lib/api/requireAdmin", () => ({
  requireAdmin: vi.fn(async () => ({
    ok: true,
    admin: { username: "custody-admin", isAdmin: true },
  })),
}));
vi.mock("@/lib/api/rateLimit", () => ({
  checkRateLimit: vi.fn(() => ({ ok: true })),
  rateLimitResponse: vi.fn(() => new Response(null, { status: 429 })),
}));

describe("withWorldMutationRoute", () => {
  it("drains an in-flight mutating request before maintenance proceeds", async () => {
    fixture.db = createTransactionalMemoryDb().db;
    let releaseWork!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseWork = resolve;
    });
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const handler = withWorldMutationRoute(
      async (_request?: Request) => {
        entered();
        await gate;
        return NextResponse.json({ ok: true });
      },
      { resolveDb: async () => fixture.db }
    );
    const pending = handler(new Request("http://localhost/api/test", { method: "POST" }));
    await started;
    let leaseId: string | null = null;
    const leaseAttempt = acquireWorldMaintenanceLease(fixture.db, {
      kind: "backup",
      owner: "test",
      drainTimeoutMs: 2000,
      leaseTtlMs: 5000,
    }).then((lease) => {
      leaseId = lease.leaseId;
      return lease;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(leaseId).toBeNull();
    const blocked = withWorldMutationRoute(
      async (_request?: Request) => NextResponse.json({ ok: true }),
      { resolveDb: async () => fixture.db }
    );
    const refused = await blocked(new Request("http://localhost/api/test", { method: "POST" }));
    expect(refused.status).toBe(409);
    releaseWork();
    expect((await pending).status).toBe(200);
    const lease = await leaseAttempt;
    expect(lease.kind).toBe("backup");
    await releaseWorldMaintenanceLease(fixture.db, lease.leaseId);
  });

  it("refuses a mutating request while maintenance custody is held", async () => {
    fixture.db = createTransactionalMemoryDb().db;
    const lease = await acquireWorldMaintenanceLease(fixture.db, {
      kind: "reset",
      owner: "test",
      leaseTtlMs: 5000,
    });
    const handler = withWorldMutationRoute(
      async (_request?: Request) => NextResponse.json({ ok: true }),
      { resolveDb: async () => fixture.db }
    );
    const response = await handler(new Request("http://localhost/api/test", { method: "PATCH" }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "world_reset_in_progress" });
    await releaseWorldMaintenanceLease(fixture.db, lease.leaseId);
    expect(
      (await handler(new Request("http://localhost/api/test", { method: "PATCH" }))).status
    ).toBe(200);
  });

  it("does not register read methods", async () => {
    fixture.db = createTransactionalMemoryDb().db;
    let collected = false;
    const originalCollection = fixture.db.collection.bind(fixture.db);
    fixture.db.collection = ((...args: Parameters<typeof originalCollection>) => {
      collected = true;
      return originalCollection(...args);
    }) as typeof originalCollection;
    const handler = withWorldMutationRoute(async (_request?: Request) =>
      NextResponse.json({ ok: true })
    );
    const response = await handler(new Request("http://localhost/api/test", { method: "GET" }));
    expect(response.status).toBe(200);
    expect(collected).toBe(false);
  });

  it("exposes a busy error type for handler-level wrappers", () => {
    expect(new WorldMaintenanceBusyError("lease-lost").message).toMatch(/custody/i);
  });

  it("leaves validation refusals off the database and overrides caught custody errors", async () => {
    fixture.db = createTransactionalMemoryDb().db;
    const lease = await acquireWorldMaintenanceLease(fixture.db, {
      kind: "backup",
      owner: "lazy-admission-test",
      leaseTtlMs: 5000,
    });
    const earlyRefusal = withWorldMutationRoute(async (_request?: Request) =>
      NextResponse.json({ error: "invalid" }, { status: 400 })
    );
    const earlyResponse = await earlyRefusal(
      new Request("http://localhost/api/validate", { method: "POST" })
    );
    expect(earlyResponse.status).toBe(400);
    const catchesCustody = withWorldMutationRoute(async (_request?: Request) => {
      try {
        const db = await (await import("@/lib/mongodb")).getDb();
        await db.collection("anything").insertOne({ touched: true });
      } catch {
        return NextResponse.json({ error: "internal" }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    });
    const refused = await catchesCustody(
      new Request("http://localhost/api/write", { method: "POST" })
    );
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "world_reset_in_progress" });
    await releaseWorldMaintenanceLease(fixture.db, lease.leaseId);
  });

  it("reuses one ticket for nested route and command custody", async () => {
    fixture.db = createTransactionalMemoryDb().db;
    let inserts = 0;
    const originalCollection = fixture.db.collection.bind(fixture.db);
    fixture.db.collection = ((name: string, ...args: unknown[]) => {
      const collection = originalCollection(name, ...(args as never[]));
      if (name === "counters") {
        const originalInsert = collection.insertOne.bind(collection);
        collection.insertOne = (async (doc: never, ...rest: never[]) => {
          inserts++;
          return originalInsert(doc, ...rest);
        }) as typeof collection.insertOne;
      }
      return collection;
    }) as typeof fixture.db.collection;
    const result = await withWorldMutationCustody(fixture.db, async () =>
      withWorldMutationCustody(fixture.db, async () => 42)
    );
    expect(result).toBe(42);
    expect(inserts).toBe(1);
  });

  it("refuses representative account, political and administrative route handlers during custody", async () => {
    fixture.db = createTransactionalMemoryDb().db;
    const lease = await acquireWorldMaintenanceLease(fixture.db, {
      kind: "backup",
      owner: "route-class-test",
      leaseTtlMs: 5000,
    });
    const { DELETE: deleteAccount } = await import("@/app/api/auth/delete-account/route");
    const { POST: inviteCoalition } =
      await import("@/app/api/country/[code]/coalitions/[id]/invite/route");
    const { PATCH: patchExtraction } = await import("@/app/api/admin/config/extraction/route");
    const { PATCH: patchPageAlerts } = await import("@/app/api/notifications/page-alerts/route");
    const jsonRequest = (url: string, method: string, body: unknown) =>
      new Request(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const responses = await Promise.all([
      deleteAccount(new Request("http://localhost/api/auth/delete-account", { method: "DELETE" })),
      inviteCoalition(
        jsonRequest("http://localhost/api/country/TER/coalitions/1/invite", "POST", {
          partySequentialId: 1,
        }),
        { params: Promise.resolve({ code: "TER", id: "1" }) }
      ),
      patchExtraction(
        jsonRequest("http://localhost/api/admin/config/extraction", "PATCH", {
          prospectingEnabled: true,
        })
      ),
      patchPageAlerts(
        jsonRequest("http://localhost/api/notifications/page-alerts", "PATCH", {
          page: "/",
          ids: ["64b000000000000000000004"],
        })
      ),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "world_reset_in_progress" });
    }
    await releaseWorldMaintenanceLease(fixture.db, lease.leaseId);
  });
});
