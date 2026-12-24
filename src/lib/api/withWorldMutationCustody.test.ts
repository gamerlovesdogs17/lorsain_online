import { describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withWorldMutationRoute } from "./withWorldMutationCustody";
import {
  acquireWorldMaintenanceLease,
  releaseWorldMaintenanceLease,
  WorldMaintenanceBusyError,
} from "@/lib/admin/worldMaintenanceCustody";

const fixture = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof createTransactionalMemoryDb>["db"],
}));

vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn(async () => fixture.db) }));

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
    const handler = withWorldMutationRoute(async (_request?: Request) => {
      entered();
      await gate;
      return NextResponse.json({ ok: true });
    });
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
    const blocked = withWorldMutationRoute(async (_request?: Request) =>
      NextResponse.json({ ok: true })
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
    const handler = withWorldMutationRoute(async (_request?: Request) =>
      NextResponse.json({ ok: true })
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
});
