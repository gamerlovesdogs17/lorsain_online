import { describe, it, expect, vi } from "vitest";
import type { Db } from "mongodb";
import { runMigrations } from "./runner";
import type { Migration } from "./types";

function makeMockDb(initialMarkers: { _id: string; completedAt: Date }[] = []): {
  db: Db;
  markers: Map<string, { _id: string; completedAt: Date; [k: string]: unknown }>;
} {
  const markers = new Map<string, { _id: string; completedAt: Date; [k: string]: unknown }>(
    initialMarkers.map((m) => [m._id, m])
  );
  type Filter = {
    _id?: string;
    ownerId?: string;
    $or?: Array<{ ownerId?: string; expiresAt?: { $lt?: Date } }>;
  };
  const matches = (doc: Record<string, unknown>, filter: Filter) => {
    if (filter._id !== undefined && doc._id !== filter._id) return false;
    if (filter.ownerId !== undefined && doc.ownerId !== filter.ownerId) return false;
    if (filter.$or) {
      return filter.$or.some((condition) => {
        if (condition.ownerId !== undefined) return doc.ownerId === condition.ownerId;
        if (condition.expiresAt?.$lt !== undefined) {
          return new Date(doc.expiresAt as string).getTime() < condition.expiresAt.$lt.getTime();
        }
        return false;
      });
    }
    return true;
  };
  const db = {
    collection: () => ({
      findOne: async (filter: { _id: string }) => markers.get(filter._id) ?? null,
      insertOne: async (doc: { _id: string; completedAt: Date; [k: string]: unknown }) => {
        // Real Mongo throws E11000 on a duplicate _id; the runner must not
        // depend on insert semantics for the forced-rerun path.
        if (markers.has(doc._id)) throw new Error(`E11000 duplicate key: ${doc._id}`);
        markers.set(doc._id, doc);
        return { acknowledged: true, insertedId: doc._id };
      },
      findOneAndUpdate: async (
        filter: Filter,
        update: { $set: Record<string, unknown> },
        opts?: { upsert?: boolean }
      ) => {
        const existing = filter._id ? markers.get(filter._id) : undefined;
        if (!existing) {
          if (!opts?.upsert) return null;
          const doc = { _id: filter._id as string, ...update.$set };
          markers.set(doc._id, doc as { _id: string; completedAt: Date; [k: string]: unknown });
          return doc;
        }
        if (!matches(existing, filter)) {
          if (opts?.upsert) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
          return null;
        }
        Object.assign(existing, update.$set);
        return existing;
      },
      updateOne: async (filter: Filter, update: { $set: Record<string, unknown> }) => {
        const existing = filter._id ? markers.get(filter._id) : undefined;
        if (!existing || !matches(existing, filter)) return { matchedCount: 0, modifiedCount: 0 };
        Object.assign(existing, update.$set);
        return { matchedCount: 1, modifiedCount: 1 };
      },
      deleteOne: async (filter: Filter) => {
        const existing = filter._id ? markers.get(filter._id) : undefined;
        if (!existing || !matches(existing, filter)) return { deletedCount: 0 };
        markers.delete(filter._id as string);
        return { deletedCount: 1 };
      },
      replaceOne: async (
        { _id }: { _id: string },
        doc: { _id: string; completedAt: Date; [k: string]: unknown },
        opts?: { upsert?: boolean }
      ) => {
        const existed = markers.has(_id);
        if (existed || opts?.upsert === true) markers.set(_id, doc);
        return { acknowledged: true, matchedCount: existed ? 1 : 0 };
      },
    }),
  } as unknown as Db;
  return { db, markers };
}

function makeMigration(
  id: string,
  opts: { idempotent?: boolean; execute?: Migration["execute"] } = {}
): Migration {
  return {
    id,
    description: `${id} description`,
    idempotent: opts.idempotent ?? true,
    execute: opts.execute ?? vi.fn().mockResolvedValue({ documentsUpdated: 1 }),
  };
}

describe("runMigrations", () => {
  it("runs migrations in registry order", async () => {
    const calls: string[] = [];
    const migrations = [
      makeMigration("a", {
        execute: async () => {
          calls.push("a");
          return {};
        },
      }),
      makeMigration("b", {
        execute: async () => {
          calls.push("b");
          return {};
        },
      }),
    ];
    const { db } = makeMockDb();

    const summary = await runMigrations(db, { migrations, dryRun: false });

    expect(calls).toEqual(["a", "b"]);
    expect(summary.ranIds).toEqual(["a", "b"]);
    expect(summary.skippedIds).toEqual([]);
  });

  it("skips migrations whose marker already exists", async () => {
    const calls: string[] = [];
    const migrations = [
      makeMigration("a", {
        execute: async () => {
          calls.push("a");
          return {};
        },
      }),
      makeMigration("b", {
        execute: async () => {
          calls.push("b");
          return {};
        },
      }),
    ];
    const { db } = makeMockDb([{ _id: "a", completedAt: new Date() }]);

    const summary = await runMigrations(db, { migrations, dryRun: false });

    expect(calls).toEqual(["b"]);
    expect(summary.ranIds).toEqual(["b"]);
    expect(summary.skippedIds).toEqual(["a"]);
  });

  it("writes a marker after each successful run", async () => {
    const migrations = [makeMigration("a", { execute: async () => ({ documentsUpdated: 5 }) })];
    const { db, markers } = makeMockDb();

    await runMigrations(db, { migrations, dryRun: false });

    expect(markers.has("a")).toBe(true);
    expect(markers.get("a")?.completedAt).toBeInstanceOf(Date);
  });

  it("does NOT write a marker on dry-run", async () => {
    const migrations = [makeMigration("a")];
    const { db, markers } = makeMockDb();

    await runMigrations(db, { migrations, dryRun: true });

    expect(markers.has("a")).toBe(false);
  });

  it("passes dryRun: true to executes when in dry-run mode", async () => {
    const seen: boolean[] = [];
    const migrations = [
      makeMigration("a", {
        execute: async (_db, ctx) => {
          seen.push(ctx.dryRun);
          return {};
        },
      }),
    ];
    const { db } = makeMockDb();

    await runMigrations(db, { migrations, dryRun: true });

    expect(seen).toEqual([true]);
  });

  it("respects --only filter (runs the named migration even if later in order, skips others)", async () => {
    const calls: string[] = [];
    const migrations = [
      makeMigration("a", {
        execute: async () => {
          calls.push("a");
          return {};
        },
      }),
      makeMigration("b", {
        execute: async () => {
          calls.push("b");
          return {};
        },
      }),
      makeMigration("c", {
        execute: async () => {
          calls.push("c");
          return {};
        },
      }),
    ];
    const { db } = makeMockDb();

    await runMigrations(db, { migrations, dryRun: false, only: ["b"] });

    expect(calls).toEqual(["b"]);
  });

  it("respects --from filter (runs from the named migration onward)", async () => {
    const calls: string[] = [];
    const migrations = [
      makeMigration("a", {
        execute: async () => {
          calls.push("a");
          return {};
        },
      }),
      makeMigration("b", {
        execute: async () => {
          calls.push("b");
          return {};
        },
      }),
      makeMigration("c", {
        execute: async () => {
          calls.push("c");
          return {};
        },
      }),
    ];
    const { db } = makeMockDb();

    await runMigrations(db, { migrations, dryRun: false, from: "b" });

    expect(calls).toEqual(["b", "c"]);
  });

  it("fails fast: throws on the first migration error and stops", async () => {
    const calls: string[] = [];
    const migrations = [
      makeMigration("a", {
        execute: async () => {
          calls.push("a");
          return {};
        },
      }),
      makeMigration("b", {
        execute: async () => {
          calls.push("b");
          throw new Error("boom");
        },
      }),
      makeMigration("c", {
        execute: async () => {
          calls.push("c");
          return {};
        },
      }),
    ];
    const { db } = makeMockDb();

    await expect(runMigrations(db, { migrations, dryRun: false })).rejects.toThrow(/boom/);
    expect(calls).toEqual(["a", "b"]);
  });

  it("skips a migration when its marker exists, regardless of idempotency", async () => {
    const calls: string[] = [];
    const migrations = [
      makeMigration("a", {
        idempotent: false,
        execute: async () => {
          calls.push("a");
          return {};
        },
      }),
    ];
    const { db } = makeMockDb([{ _id: "a", completedAt: new Date() }]);

    const summary = await runMigrations(db, { migrations, dryRun: false });

    expect(calls).toEqual([]);
    expect(summary.skippedIds).toEqual(["a"]);
  });

  it("--force with --only re-runs an idempotent migration whose marker exists", async () => {
    const calls: string[] = [];
    const migrations = [
      makeMigration("a", {
        idempotent: true,
        execute: async () => {
          calls.push("a");
          return {};
        },
      }),
    ];
    const { db } = makeMockDb([{ _id: "a", completedAt: new Date() }]);

    await runMigrations(db, { migrations, dryRun: false, only: ["a"], force: true });

    expect(calls).toEqual(["a"]);
  });

  it("throws when --from references an unknown id", async () => {
    const migrations = [makeMigration("a")];
    const { db } = makeMockDb();

    await expect(runMigrations(db, { migrations, dryRun: false, from: "nope" })).rejects.toThrow(
      /--from/
    );
  });
  it("rejects an unsafe forced selection before any migration writes", async () => {
    const first = makeMigration("safe");
    const unsafe = makeMigration("unsafe", { idempotent: false });
    const { db, markers } = makeMockDb([{ _id: "unsafe", completedAt: new Date() }]);
    const before = [...markers.entries()];
    await expect(
      runMigrations(db, {
        migrations: [first, unsafe],
        dryRun: false,
        only: ["safe", "unsafe"],
        force: true,
      })
    ).rejects.toThrow("Cannot force non-idempotent migration: unsafe");
    expect(first.execute).not.toHaveBeenCalled();
    expect(unsafe.execute).not.toHaveBeenCalled();
    expect([...markers.entries()]).toEqual(before);
  });

  it.each([
    { only: ["safe", "typo"] },
    { only: [] },
    { only: ["safe"], from: "safe" },
    { force: true },
  ])("rejects invalid selection before writes: %j", async (selection) => {
    const migration = makeMigration("safe");
    const { db, markers } = makeMockDb();
    await expect(
      runMigrations(db, {
        migrations: [migration],
        dryRun: false,
        ...selection,
      })
    ).rejects.toThrow();
    expect(migration.execute).not.toHaveBeenCalled();
    expect(markers.size).toBe(0);
  });

  it("executes a repeated forced id only once", async () => {
    const migration = makeMigration("safe");
    const { db } = makeMockDb();
    await runMigrations(db, {
      migrations: [migration],
      dryRun: false,
      only: ["safe", "safe"],
      force: true,
    });
    expect(migration.execute).toHaveBeenCalledTimes(1);
  });

  it("records a failed migration in the upgrade journal, writes no marker, and blocks turns", async () => {
    const migrations = [
      makeMigration("a"),
      makeMigration("b", {
        execute: async () => {
          throw new Error("boom");
        },
      }),
      makeMigration("c"),
    ];
    const { db, markers } = makeMockDb();
    await expect(runMigrations(db, { migrations, dryRun: false })).rejects.toThrow(/boom/);
    expect(markers.has("a")).toBe(true);
    expect(markers.has("b")).toBe(false);
    expect(markers.has("c")).toBe(false);
    expect(markers.has("__upgrade_lock__")).toBe(false);
    const state = markers.get("__upgrade_state__");
    expect(state).toMatchObject({
      status: "failed",
      activeMigrationId: "b",
      error: "boom",
    });
  });

  it("clears a failed idempotent migration journal entry after a successful retry", async () => {
    const failing = makeMigration("b", {
      idempotent: true,
      execute: async () => {
        throw new Error("boom");
      },
    });
    const { db, markers } = makeMockDb();
    await expect(runMigrations(db, { migrations: [failing], dryRun: false })).rejects.toThrow(
      /boom/
    );
    expect(markers.get("__upgrade_state__")).toMatchObject({ status: "failed" });

    const fixed = makeMigration("b", { idempotent: true });
    await runMigrations(db, { migrations: [fixed], dryRun: false });
    expect(markers.has("b")).toBe(true);
    expect(markers.get("__upgrade_state__")).toMatchObject({
      status: "completed",
      activeMigrationId: null,
      lastFailure: { migrationId: "b", error: "boom" },
    });
  });

  it("requires explicit recovery before retrying a failed non-idempotent migration", async () => {
    const failing = makeMigration("b", {
      idempotent: false,
      execute: async () => {
        throw new Error("boom");
      },
    });
    const { db, markers } = makeMockDb();
    await expect(runMigrations(db, { migrations: [failing], dryRun: false })).rejects.toThrow(
      /boom/
    );
    const retry = makeMigration("b", { idempotent: false });
    await expect(runMigrations(db, { migrations: [retry], dryRun: false })).rejects.toThrow(
      /--recover-failed/
    );
    expect(retry.execute).not.toHaveBeenCalled();
    await runMigrations(db, { migrations: [retry], dryRun: false, recoverFailed: true });
    expect(retry.execute).toHaveBeenCalledTimes(1);
    expect(markers.get("__upgrade_state__")).toMatchObject({ status: "completed" });
  });

  it("refuses to take over an interrupted upgrade unless recoverInterrupted is set", async () => {
    const migration = makeMigration("a");
    const now = new Date();
    const { db, markers } = makeMockDb();
    markers.set("__upgrade_state__", {
      _id: "__upgrade_state__",
      kind: "upgrade_state",
      status: "running",
      activeMigrationId: "a",
      startedAt: now,
      updatedAt: now,
      completedAt: now,
    });
    await expect(runMigrations(db, { migrations: [migration], dryRun: false })).rejects.toThrow(
      /interrupted/
    );
    expect(migration.execute).not.toHaveBeenCalled();
    expect(markers.has("__upgrade_lock__")).toBe(false);

    await runMigrations(db, { migrations: [migration], dryRun: false, recoverInterrupted: true });
    expect(migration.execute).toHaveBeenCalledTimes(1);
    expect(markers.get("__upgrade_state__")).toMatchObject({ status: "completed" });
  });

  it("serializes concurrent runners through the upgrade lease", async () => {
    const gate: { release?: () => void } = {};
    let started = false;
    let calls = 0;
    const migration = makeMigration("a", {
      execute: async () => {
        calls += 1;
        started = true;
        await new Promise<void>((resolve) => {
          gate.release = resolve;
        });
        return {};
      },
    });
    const { db } = makeMockDb();
    const first = runMigrations(db, { migrations: [migration], dryRun: false, lockWaitMs: 2000 });
    while (!started) await new Promise((resolve) => setTimeout(resolve, 5));
    const second = runMigrations(db, { migrations: [migration], dryRun: false, lockWaitMs: 2000 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    gate.release?.();
    const [firstSummary, secondSummary] = await Promise.all([first, second]);
    expect(calls).toBe(1);
    expect(firstSummary.ranIds).toEqual(["a"]);
    expect(secondSummary.ranIds).toEqual([]);
    expect(secondSummary.skippedIds).toEqual(["a"]);
  });

  it("refuses to run older code against a world stamped with a newer schema", async () => {
    const migration = makeMigration("a");
    const { db, markers } = makeMockDb();
    markers.set("__upgrade_state__", {
      _id: "__upgrade_state__",
      kind: "upgrade_state",
      status: "completed",
      worldSchemaVersion: 99,
      completedAt: new Date(),
    });
    await expect(runMigrations(db, { migrations: [migration], dryRun: false })).rejects.toThrow(
      /newer/
    );
    expect(migration.execute).not.toHaveBeenCalled();
    expect(markers.has("a")).toBe(false);
  });
});
