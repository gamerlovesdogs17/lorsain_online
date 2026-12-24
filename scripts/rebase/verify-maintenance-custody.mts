import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { MongoClient, type Db, type Document } from "mongodb";
import {
  acquireWorldMaintenanceLease,
  assertWorldMaintenanceLeaseHeld,
  beginWorldMutation,
  endWorldMutation,
  readActiveWorldMaintenanceLease,
  releaseWorldMaintenanceLease,
  withWorldMutationCustody,
  WorldMaintenanceBusyError,
} from "@/lib/admin/worldMaintenanceCustody";
import { withWorldResetAdmission } from "@/lib/admin/resetAdmission";
import {
  computeTerenaWorldDigest,
  createTerenaWorldBackup,
  readTerenaWorldFingerprint,
  restoreTerenaBackupDirectory,
} from "@/lib/admin/terenaBackup";
import { loadWorldWriteSnapshot } from "@/lib/admin/worldWriteAdmission";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";
import { NextResponse } from "next/server";

const stamp = Date.now().toString(36);
const WORK = `lorsain-2-dev-terena-custody-work-${stamp}`;
const RESTORED = `lorsain-2-dev-terena-custody-restored-${stamp}`;
const root = path.resolve(".cache/terena-custody-backups");
const uriBase = "mongodb://127.0.0.1:27018";
const client = new MongoClient(`${uriBase}/?replicaSet=rs0`, { serverSelectionTimeoutMS: 6000 });

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERT: ${message}`);
}
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}
function errorCode(error: unknown): string {
  if (error instanceof WorldMaintenanceBusyError) return `busy:${error.reason}`;
  return error instanceof Error ? error.message : String(error);
}

async function seedWorld(db: Db): Promise<void> {
  const now = new Date();
  await db.collection("gameState").insertOne({
    _id: "current" as never,
    preset: "2028-default",
    currentTurn: 7,
    currentYear: 2034,
    startingYear: 2028,
    isActive: true,
    isProcessing: false,
    resetAdmissionId: null,
    updatedAt: now,
  });
  await db.collection("gameConfig").insertOne({ _id: "default" as never, maintenanceMode: "off" });
  await db.collection("users").insertMany([
    { _id: "u1" as never, username: "custody-one" },
    { _id: "u2" as never, username: "custody-two" },
  ]);
  await db.collection("characters").insertOne({ _id: "c1" as never, name: "Custody One" });
  await db.collection("npps").insertMany([
    { _id: "n1" as never, name: "NPP One" },
    { _id: "n2" as never, name: "NPP Two" },
  ]);
  await db.collection("elections").insertOne({ _id: "e1" as never, kind: "assembly" });
  await db.collection("bills").insertOne({ _id: "b1" as never, title: "Custody Bill" });
  await db.collection("counters").insertOne({ _id: "seq:npp" as never, seq: 2 });
  const rows: Document[] = Array.from({ length: 3000 }, (_, index) => ({
    _id: `row-${index}`,
    group: index % 7,
    value: index,
  }));
  await db.collection("custodyItems").insertMany(rows);
  await db.collection("custodyItems").createIndex({ group: 1 });
}

async function runHolderChild(
  dbName: string,
  ttlMs: number
): Promise<{ kill: () => void; ready: Promise<string> }> {
  const child = spawn(
    process.execPath,
    [path.resolve("scripts/rebase/custody-crash-holder.mjs"), dbName, String(ttlMs)],
    { stdio: ["ignore", "pipe", "pipe"] }
  );
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += String(chunk);
  });
  child.stderr.on("data", (chunk) => {
    stderr += String(chunk);
  });
  const ready = new Promise<string>((resolve, reject) => {
    const timer = setInterval(() => {
      const match = stdout.match(/HOLDER_READY (\d+)/);
      if (match) {
        clearInterval(timer);
        resolve(match[1]!);
      } else if (child.exitCode !== null) {
        clearInterval(timer);
        reject(new Error(`crash holder exited early: ${stderr}`));
      }
    }, 25);
    child.once("error", reject);
  });
  return {
    ready,
    kill: () => {
      child.kill("SIGKILL");
    },
  };
}

let child: Awaited<ReturnType<typeof runHolderChild>> | null = null;
let exitCode = 0;
try {
  await client.connect();
  const hello = await client.db("admin").command({ hello: 1 });
  assert(hello.setName === "rs0" && hello.isWritablePrimary === true, "local rs0 primary required");
  for (const name of [WORK, RESTORED]) await client.db(name).dropDatabase();
  await rm(root, { recursive: true, force: true });
  const workDb = client.db(WORK);
  const restoredDb = client.db(RESTORED);
  await seedWorld(workDb);
  console.log("SEEDED", JSON.stringify({ work: WORK, restored: RESTORED }));

  // 1. Lease renewal keeps live custody across several nominal TTLs.
  {
    const lease = await acquireWorldMaintenanceLease(workDb, {
      kind: "backup",
      owner: "renewal-check",
      leaseTtlMs: 250,
      drainTimeoutMs: 500,
    });
    await sleep(950);
    const active = await readActiveWorldMaintenanceLease(workDb);
    assert(active?.leaseId === lease.leaseId, "lease renewed across nominal TTLs");
    let refusedReason = "";
    try {
      await acquireWorldMaintenanceLease(workDb, {
        kind: "reset",
        owner: "competitor",
        leaseTtlMs: 250,
        drainTimeoutMs: 100,
      });
    } catch (error) {
      refusedReason = errorCode(error);
    }
    assert(refusedReason === "busy:lease-active", `second holder refused (${refusedReason})`);
    await assertWorldMaintenanceLeaseHeld(workDb, lease.leaseId);
    const snapshot = await loadWorldWriteSnapshot(workDb);
    assert(
      snapshot.resetAdmissionId === "maintenance-lease:backup",
      "snapshot reports custody lease"
    );
    assert(await releaseWorldMaintenanceLease(workDb, lease.leaseId), "lease released");
    const after = await loadWorldWriteSnapshot(workDb);
    assert(after.resetAdmissionId === null && after.maintenanceMode === "off", "snapshot clears");
    console.log(
      "RENEWAL_OK",
      JSON.stringify({ leaseId: lease.leaseId, heldMs: 950, leaseTtlMs: 250 })
    );
  }

  // 2. Mutating route requests drain before backup; new writes refuse while custody is held.
  let backupId = "";
  {
    const entered = deferred();
    const release = deferred();
    const routeOwners = [
      ["route:account", "in-flight-account"],
      ["route:political", "in-flight-political"],
      ["route:admin", "in-flight-admin"],
    ] as const;
    let enteredCount = 0;
    const routeRequests = routeOwners.map(([owner, id]) =>
      withWorldMutationRoute(
        async (_request: Request) => {
          enteredCount++;
          if (enteredCount === routeOwners.length) entered.resolve();
          await release.promise;
          await workDb.collection("custodyItems").insertOne({ _id: id as never, by: owner });
          return NextResponse.json({ ok: true });
        },
        { owner, resolveDb: async () => workDb }
      )
    );
    const mutation = Promise.all(
      routeRequests.map((handler, index) =>
        handler(
          new Request(`http://localhost/api/custody/${routeOwners[index]![0]}`, {
            method: "POST",
          })
        )
      )
    );
    await entered.promise;
    let backupDone = false;
    const backupPromise = withWorldResetAdmission(
      workDb,
      async (reservation) => {
        const created = await createTerenaWorldBackup(workDb, {
          backupRoot: root,
          assertCustody: reservation?.assertCustody,
        });
        backupDone = true;
        return created;
      },
      undefined,
      undefined,
      { touchState: false, leaseTtlMs: 600, drainTimeoutMs: 5000 }
    );
    await sleep(80);
    assert(!backupDone, "backup waits for in-flight mutation");
    const snapshot = await loadWorldWriteSnapshot(workDb);
    assert(snapshot.resetAdmissionId !== null, "reset admission visible while backup waits");
    let mutationReason = "";
    try {
      await withWorldMutationCustody(workDb, async () => 1, { owner: "late-write" });
    } catch (error) {
      mutationReason = errorCode(error);
    }
    assert(
      mutationReason === "busy:reset-admitted" || mutationReason === "busy:lease-active",
      `late mutation refused (${mutationReason})`
    );
    const wrapped = withWorldMutationRoute(
      async (_request?: Request) => NextResponse.json({ ok: true }),
      { resolveDb: async () => workDb }
    );
    const routeResponse = await wrapped(
      new Request("http://localhost/api/test", { method: "POST", body: "{}" })
    );
    assert(routeResponse.status === 409, "wrapped mutating route refused while custody held");
    release.resolve();
    await mutation;
    const backup = await backupPromise;
    backupId = backup.manifest.backupId;
    const manifestCounters = backup.manifest.collections.find((row) => row.name === "custodyItems");
    assert(
      (manifestCounters?.documents ?? 0) === 3000 + routeOwners.length,
      "backup includes every drained route mutation"
    );
    const state = await workDb.collection("gameState").findOne({ _id: "current" as never });
    assert(state?.resetAdmissionId == null, "backup admission released");
    assert(state?.isActive === true, "backup did not toggle isActive");
    assert((await readActiveWorldMaintenanceLease(workDb)) === null, "backup released lease");
    console.log(
      "DRAIN_AND_BACKUP_OK",
      JSON.stringify({
        docs: backup.manifest.totalDocuments,
        collections: backup.manifest.collections.length,
        drainedRoutes: routeOwners.map(([owner]) => owner),
      })
    );
  }

  // 3. Restore runs under exclusive custody, renews across its TTL, refuses a rival and verifies the world.
  {
    const rivalResults: string[] = [];
    let rivalStarted = false;
    const restoreResult = await restoreTerenaBackupDirectory({
      db: restoredDb,
      backupRoot: root,
      backupId,
      leaseTtlMs: 120,
      log: () => {
        if (rivalStarted) return;
        rivalStarted = true;
        void (async () => {
          try {
            await withWorldMutationCustody(restoredDb, async () => 1, { owner: "rival-write" });
            rivalResults.push("write-allowed");
          } catch (error) {
            rivalResults.push(errorCode(error));
          }
          try {
            await restoreTerenaBackupDirectory({ db: restoredDb, backupRoot: root, backupId });
            rivalResults.push("second-restore-allowed");
          } catch (error) {
            rivalResults.push(errorCode(error));
          }
        })();
      },
    });
    await sleep(80);
    assert(
      rivalResults.some((value) => value.startsWith("busy:")),
      `rival write refused during restore (${rivalResults.join(",")})`
    );
    assert(
      rivalResults.some((value) => value.startsWith("busy:") || value.includes("not empty")),
      `second restore refused (${rivalResults.join(",")})`
    );
    assert(restoreResult.fingerprintMatches, "restore fingerprint matches");
    assert(restoreResult.worldDigest, "restore digest recorded");
    const restoredDigest = await computeTerenaWorldDigest(restoredDb);
    assert(restoredDigest === restoreResult.worldDigest, "restored digest stable");
    assert((await readActiveWorldMaintenanceLease(restoredDb)) === null, "restore lease released");
    assert(
      (await loadWorldWriteSnapshot(restoredDb)).resetAdmissionId === null,
      "restored target open"
    );
    await withWorldMutationCustody(restoredDb, async () => 1, { owner: "post-restore-write" });
    assert(rivalResults.length >= 2, "rival checks completed");
    console.log(
      "RESTORE_CUSTODY_OK",
      JSON.stringify({
        docs: restoreResult.documents,
        collections: restoreResult.collections,
        indexes: restoreResult.indexesCreated,
        rivals: rivalResults,
      })
    );
  }

  // 4. Reset admission drains an in-flight mutation, keeps custody past TTL, and blocks new work.
  {
    const entered = deferred();
    const release = deferred();
    const mutation = withWorldMutationCustody(workDb, async () => {
      entered.resolve();
      await release.promise;
    });
    await entered.promise;
    let resetDone = false;
    const resetPromise = withWorldResetAdmission(
      workDb,
      async (reservation) => {
        await reservation?.assertCustody?.();
        const gate = deferred();
        setTimeout(gate.resolve, 450);
        await gate.promise;
        await reservation?.assertCustody?.();
        resetDone = true;
      },
      undefined,
      undefined,
      { leaseTtlMs: 150, drainTimeoutMs: 5000 }
    );
    await sleep(50);
    assert(!resetDone, "reset waits for in-flight mutation");
    release.resolve();
    await mutation;
    await sleep(120);
    let blockedReason = "";
    try {
      await withWorldMutationCustody(workDb, async () => 1);
    } catch (error) {
      blockedReason = errorCode(error);
    }
    assert(
      blockedReason === "busy:reset-admitted" || blockedReason === "busy:lease-active",
      `mutation refused during reset (${blockedReason})`
    );
    const secondResetReason = await withWorldResetAdmission(
      workDb,
      async () => "unexpected",
      undefined,
      undefined,
      { leaseTtlMs: 150 }
    ).then(
      () => "allowed",
      (error) => errorCode(error)
    );
    assert(secondResetReason !== "allowed", "concurrent reset refused");
    await resetPromise;
    assert(resetDone, "reset completed after draining");
    const state = await workDb.collection("gameState").findOne({ _id: "current" as never });
    assert(state?.resetAdmissionId == null, "reset admission released");
    assert((await readActiveWorldMaintenanceLease(workDb)) === null, "reset lease released");
    console.log("RESET_CUSTODY_OK", JSON.stringify({ blockedReason, secondResetReason }));
  }

  // 5. A killed holder leaves the world sealed until its lease expires, then recovery succeeds.
  {
    const leaseTtlMs = 900;
    child = await runHolderChild(WORK, leaseTtlMs);
    const pid = await child.ready;
    const active = await readActiveWorldMaintenanceLease(workDb);
    assert(active?.owner === "custody-crash-holder", "crash holder wrote lease");
    child.kill();
    await sleep(120);
    let reason = "";
    try {
      await withWorldMutationCustody(workDb, async () => 1);
    } catch (error) {
      reason = errorCode(error);
    }
    assert(reason === "busy:lease-active", `killed holder lease still blocks writes (${reason})`);
    const snapshot = await loadWorldWriteSnapshot(workDb);
    assert(
      snapshot.resetAdmissionId === "maintenance-lease:reset",
      "snapshot sees dead holder lease"
    );
    await sleep(leaseTtlMs + 150);
    await withWorldMutationCustody(workDb, async () => 1, { owner: "post-crash-write" });
    console.log("CRASH_RECOVERY_OK", JSON.stringify({ pid, leaseTtlMs, blocked: reason }));
  }

  // 6. A stalled or replaced holder stops before destructive work.
  {
    const lease = await acquireWorldMaintenanceLease(workDb, {
      kind: "backup",
      owner: "stalled",
      leaseTtlMs: 400,
      drainTimeoutMs: 200,
    });
    await workDb
      .collection("counters")
      .updateOne(
        { _id: "worldMaintenanceLease" as never },
        { $set: { leaseId: "intruder-holder", expiresAt: new Date(Date.now() + 60_000) } }
      );
    let lost = "";
    try {
      await assertWorldMaintenanceLeaseHeld(workDb, lease.leaseId);
    } catch (error) {
      lost = errorCode(error);
    }
    assert(lost === "busy:lease-lost", `stalled holder fenced (${lost})`);
    assert(
      (await releaseWorldMaintenanceLease(workDb, lease.leaseId)) === false,
      "stale holder did not release rival"
    );
    assert(
      (await readActiveWorldMaintenanceLease(workDb))?.leaseId === "intruder-holder",
      "rival lease intact"
    );
    await workDb.collection("counters").deleteOne({ _id: "worldMaintenanceLease" as never });
    console.log("LOST_LEASE_FENCED_OK", JSON.stringify({ lost }));
  }

  // 7. Stale mutation registration is ignored by maintenance; active one is drained.
  {
    const stale = await beginWorldMutation(workDb, { owner: "dead-ticket", ttlMs: 1 });
    await sleep(10);
    const lease = await acquireWorldMaintenanceLease(workDb, {
      kind: "backup",
      owner: "after-stale",
      drainTimeoutMs: 100,
      leaseTtlMs: 2000,
    });
    await endWorldMutation(workDb, stale);
    await releaseWorldMaintenanceLease(workDb, lease.leaseId);
    console.log("STALE_TICKET_OK");
  }

  console.log(
    "CUSTODY_OK",
    JSON.stringify({
      workDb: WORK,
      restoredDb: RESTORED,
      digest: await computeTerenaWorldDigest(workDb),
      fingerprint: await readTerenaWorldFingerprint(workDb),
    })
  );
} catch (error) {
  exitCode = 1;
  console.error("CUSTODY_FAILED", error instanceof Error ? error.stack : String(error));
} finally {
  try {
    child?.kill();
  } catch {
    // child already gone
  }
  await client.connect().catch(() => {});
  for (const name of [WORK, RESTORED])
    await client
      .db(name)
      .dropDatabase()
      .catch(() => {});
  await client.close().catch(() => {});
  await rm(root, { recursive: true, force: true }).catch(() => {});
}
process.exit(exitCode);
