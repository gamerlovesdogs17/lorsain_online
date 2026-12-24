import { describe, expect, it, vi } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { withWorldResetAdmission } from "./resetAdmission";
import {
  acquireWorldMaintenanceLease,
  assertWorldMaintenanceLeaseHeld,
  beginWorldMutation,
  endWorldMutation,
  readActiveWorldMaintenanceLease,
  releaseWorldMaintenanceLease,
  withWorldMaintenanceLease,
  withWorldMutationCustody,
  WorldMaintenanceBusyError,
} from "./worldMaintenanceCustody";

function fixture() {
  const state = createTransactionalMemoryDb();
  state.memory.seed("gameState", [
    { _id: "current", currentTurn: 10, isActive: true, isProcessing: false },
  ]);
  return state;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

describe("world maintenance custody", () => {
  it("refuses a new mutation while a maintenance lease is held", async () => {
    const { db } = fixture();
    const lease = await acquireWorldMaintenanceLease(db, { kind: "backup", owner: "test" });
    await expect(withWorldMutationCustody(db, async () => 1)).rejects.toBeInstanceOf(
      WorldMaintenanceBusyError
    );
    expect(await releaseWorldMaintenanceLease(db, lease.leaseId)).toBe(true);
    await expect(withWorldMutationCustody(db, async () => 2)).resolves.toBe(2);
  });

  it("drains a pre-existing in-flight mutation before teardown starts", async () => {
    const { db } = fixture();
    const entered = deferred();
    const release = deferred();
    const mutation = withWorldMutationCustody(db, async () => {
      entered.resolve();
      await release.promise;
      return "done";
    });
    await entered.promise;
    const teardown = vi.fn();
    const admission = withWorldResetAdmission(
      db,
      async (reservation) => {
        teardown();
        expect(reservation?.id).toEqual(expect.any(String));
      },
      undefined,
      undefined,
      { drainTimeoutMs: 2000, leaseTtlMs: 5000 }
    );
    await new Promise((r) => setTimeout(r, 40));
    expect(teardown).not.toHaveBeenCalled();
    await expect(withWorldMutationCustody(db, async () => "late")).rejects.toBeInstanceOf(
      WorldMaintenanceBusyError
    );
    release.resolve();
    await expect(mutation).resolves.toBe("done");
    await admission;
    expect(teardown).toHaveBeenCalledTimes(1);
    await expect(withWorldMutationCustody(db, async () => "after")).resolves.toBe("after");
  });

  it("fails closed and releases its own claim when tickets do not drain", async () => {
    const { db, memory } = fixture();
    const stuck = await beginWorldMutation(db, { ttlMs: 60_000 });
    await expect(
      withWorldResetAdmission(db, async () => "never", undefined, undefined, {
        drainTimeoutMs: 40,
        leaseTtlMs: 5000,
      })
    ).rejects.toBeInstanceOf(WorldMaintenanceBusyError);
    const state = memory.collection("gameState").docs[0];
    expect(state.resetAdmissionId).toBeNull();
    expect(await readActiveWorldMaintenanceLease(db)).toBeNull();
    await endWorldMutation(db, stuck);
    await expect(
      acquireWorldMaintenanceLease(db, { kind: "reset", owner: "retry" })
    ).resolves.toMatchObject({ kind: "reset" });
  });

  it("rejects a second active lease and reclaims an expired one", async () => {
    const { db } = fixture();
    const first = await acquireWorldMaintenanceLease(db, {
      kind: "reset",
      owner: "one",
      leaseTtlMs: 60_000,
    });
    await expect(
      acquireWorldMaintenanceLease(db, { kind: "backup", owner: "two", leaseTtlMs: 60_000 })
    ).rejects.toMatchObject({ reason: "lease-active", activeKind: "reset" });
    expect((await readActiveWorldMaintenanceLease(db))?.leaseId).toBe(first.leaseId);
    await releaseWorldMaintenanceLease(db, first.leaseId);
    const expired = await acquireWorldMaintenanceLease(db, {
      kind: "backup",
      owner: "old",
      leaseTtlMs: 1,
      now: new Date(Date.now() - 1000),
    });
    expect(expired.leaseId).not.toBe(first.leaseId);
    const takeover = await acquireWorldMaintenanceLease(db, {
      kind: "reset",
      owner: "new",
      leaseTtlMs: 60_000,
    });
    expect(takeover.kind).toBe("reset");
    await releaseWorldMaintenanceLease(db, takeover.leaseId);
  });

  it("ignores an expired mutation ticket so a killed request cannot block maintenance", async () => {
    const { db } = fixture();
    const stale = await beginWorldMutation(db, {
      owner: "dead",
      ttlMs: 1,
    });
    await new Promise((r) => setTimeout(r, 5));
    const lease = await acquireWorldMaintenanceLease(db, {
      kind: "reset",
      owner: "test",
      drainTimeoutMs: 100,
    });
    expect(lease.kind).toBe("reset");
    await endWorldMutation(db, stale);
    await releaseWorldMaintenanceLease(db, lease.leaseId);
  });

  it("renews a live lease across several nominal TTLs and refuses another holder", async () => {
    const { db } = fixture();
    const lease = await acquireWorldMaintenanceLease(db, {
      kind: "backup",
      owner: "long-backup",
      leaseTtlMs: 120,
      drainTimeoutMs: 100,
    });
    await new Promise((resolve) => setTimeout(resolve, 420));
    const active = await readActiveWorldMaintenanceLease(db);
    expect(active?.leaseId).toBe(lease.leaseId);
    await expect(
      acquireWorldMaintenanceLease(db, {
        kind: "reset",
        owner: "second",
        leaseTtlMs: 120,
        drainTimeoutMs: 50,
      })
    ).rejects.toMatchObject({ reason: "lease-active" });
    await assertWorldMaintenanceLeaseHeld(db, lease.leaseId);
    expect(await releaseWorldMaintenanceLease(db, lease.leaseId)).toBe(true);
  });

  it("stops a holder whose lease was taken over before a destructive step", async () => {
    const { db, memory } = fixture();
    const lease = await acquireWorldMaintenanceLease(db, {
      kind: "reset",
      owner: "old",
      leaseTtlMs: 5000,
    });
    await memory.collection("counters").updateOne(
      { _id: "worldMaintenanceLease" },
      {
        $set: {
          leaseId: "other-holder",
          expiresAt: new Date(Date.now() + 60_000),
        },
      }
    );
    await expect(assertWorldMaintenanceLeaseHeld(db, lease.leaseId)).rejects.toMatchObject({
      reason: "lease-lost",
    });
    expect(await releaseWorldMaintenanceLease(db, lease.leaseId)).toBe(false);
    expect((await readActiveWorldMaintenanceLease(db))?.leaseId).toBe("other-holder");
  });

  it("fences work inside withWorldMaintenanceLease when custody expires or changes", async () => {
    const { db, memory } = fixture();
    let stepRan = false;
    const pending = withWorldMaintenanceLease(
      db,
      { kind: "backup", owner: "fenced", leaseTtlMs: 5000 },
      async (lease) => {
        await assertWorldMaintenanceLeaseHeld(db, lease.leaseId);
        await memory
          .collection("counters")
          .updateOne(
            { _id: "worldMaintenanceLease" },
            { $set: { expiresAt: new Date(Date.now() - 1000) } }
          );
        await assertWorldMaintenanceLeaseHeld(db, lease.leaseId);
        stepRan = true;
      }
    );
    await expect(pending).rejects.toBeInstanceOf(WorldMaintenanceBusyError);
    expect(stepRan).toBe(false);
  });
});
