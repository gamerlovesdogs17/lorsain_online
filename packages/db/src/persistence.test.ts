import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createDb } from "./index";
import { worldState } from "./schema/geography";
import { simCommands } from "./schema/gameplay";
import { accounts } from "./schema/accounts";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("persistence & commands", () => {
  const db = createDb(url!);

  it("world_state survives re-read (initialization persisted)", async () => {
    const a = await db.select().from(worldState).limit(1);
    expect(a[0]?.scenarioId).toBeTruthy();
    const b = await db.select().from(worldState).limit(1);
    expect(b[0]?.id).toBe(a[0]!.id);
    expect(b[0]?.tickIndex).toBe(a[0]!.tickIndex);
  });

  it("idempotent sim_commands key rejects duplicates", async () => {
    const key = `idem_${Date.now()}`;
    await db.insert(simCommands).values({
      type: "noop_test",
      idempotencyKey: key,
      payload: {},
      status: "done",
    });
    await expect(
      db.insert(simCommands).values({
        type: "noop_test",
        idempotencyKey: key,
        payload: {},
        status: "pending",
      }),
    ).rejects.toThrow();
  });

  it("concurrent inserts of distinct accounts succeed", async () => {
    const stamp = Date.now();
    await Promise.all(
      [0, 1, 2, 3].map((i) =>
        db.insert(accounts).values({
          username: `conc_${stamp}_${i}`,
          email: `conc_${stamp}_${i}@t.local`,
          passwordHash: "x",
          emailVerified: true,
        }),
      ),
    );
    const rows = await db.execute(sql`select count(*)::int as n from accounts where username like ${`conc_${stamp}_%`}`);
    // postgres-js / drizzle return shape varies
    const n = Array.isArray(rows)
      ? (rows as unknown as { n: number }[])[0]?.n
      : (rows as unknown as { rows: { n: number }[] }).rows?.[0]?.n;
    expect(Number(n)).toBe(4);
  });
});
