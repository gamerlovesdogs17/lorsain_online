import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import {
  LEDGER_ENTRY_RETENTION_TURNS,
  MONEY_JOURNAL_RETENTION_TURNS,
  pruneMoneyJournals,
} from "./moneyJournalPrune";

const CURRENT_TURN = MONEY_JOURNAL_RETENTION_TURNS + 400;
const OLD = CURRENT_TURN - MONEY_JOURNAL_RETENTION_TURNS - 1;
const RECENT = CURRENT_TURN - MONEY_JOURNAL_RETENTION_TURNS;
const LEDGER_OLD = CURRENT_TURN - LEDGER_ENTRY_RETENTION_TURNS - 1;
const LEDGER_RECENT = CURRENT_TURN - LEDGER_ENTRY_RETENTION_TURNS;

let db: Db;

async function ids(collection: string): Promise<string[]> {
  const rows = await db.collection(collection).find({}).toArray();
  return rows.map((row) => String(row._id)).sort();
}

beforeEach(async () => {
  db = createInMemoryDb() as unknown as Db;
  await db
    .collection<{ _id: string }>("gameState")
    .insertOne({ _id: "current", currentTurn: CURRENT_TURN, isProcessing: false } as never);
});

describe("pruneMoneyJournals", () => {
  it("deletes ledger entries older than the window and keeps the window", async () => {
    await db.collection("ledgerEntries").insertMany([
      { _id: "old", turn: LEDGER_OLD },
      { _id: "edge", turn: LEDGER_RECENT },
      { _id: "new", turn: CURRENT_TURN },
    ] as never);

    const result = await pruneMoneyJournals(db);

    expect(result).toMatchObject({ cutoff: RECENT, ledgerEntries: 1 });
    expect(await ids("ledgerEntries")).toEqual(["edge", "new"]);
  });

  it("deletes only terminal, fully projected moves of allowlisted kinds", async () => {
    const kind = "manufacturing.product.advertising";
    await db.collection("bankMoneyMoves").insertMany([
      { _id: "applied", kind, status: "applied", turn: OLD },
      { _id: "rejected", kind, status: "rejected", turn: OLD },
      {
        _id: "projected",
        kind,
        status: "applied",
        turn: OLD,
        projections: [{ collection: "ledgerEntries" }],
        projectionsCompletedAt: new Date(),
      },
      { _id: "recent", kind, status: "applied", turn: RECENT },
      { _id: "partial", kind, status: "partial", turn: OLD },
      {
        _id: "unfinished",
        kind,
        status: "applied",
        turn: OLD,
        projections: [{ collection: "ledgerEntries" }],
      },
      {
        _id: "recovery",
        kind,
        status: "applied",
        turn: OLD,
        treasuryReserveRecoveryPending: true,
      },
      { _id: "media-order", kind: "political-media-order", status: "applied", turn: OLD },
      { _id: "sovereign", kind: "sovereign_maturity_payout", status: "applied", turn: OLD },
    ] as never);

    const result = await pruneMoneyJournals(db);

    expect(result.bankMoneyMoves).toBe(3);
    expect(await ids("bankMoneyMoves")).toEqual([
      "media-order",
      "partial",
      "recent",
      "recovery",
      "sovereign",
      "unfinished",
    ]);
  });

  it("skips while a turn holds the processing lock", async () => {
    await db
      .collection<{ _id: string }>("gameState")
      .updateOne({ _id: "current" }, { $set: { isProcessing: true } });
    await db.collection("ledgerEntries").insertOne({ _id: "old", turn: OLD } as never);

    const result = await pruneMoneyJournals(db);

    expect(result.skipped).toBe("turn-processing");
    expect(await ids("ledgerEntries")).toEqual(["old"]);
  });

  it("deletes one batch of the oldest rows per run", async () => {
    const turns = [LEDGER_OLD, LEDGER_OLD - 1, LEDGER_OLD - 4, LEDGER_OLD - 2, LEDGER_OLD - 3];
    await db.collection("ledgerEntries").insertMany(
      turns.map((turn) => ({
        _id: `t${turn}`,
        turn,
      })) as never
    );

    const first = await pruneMoneyJournals(db, { ledgerBatch: 3 });
    expect(first.ledgerEntries).toBe(3);
    expect(await ids("ledgerEntries")).toEqual([`t${turns[1]}`, `t${turns[0]}`]);

    const second = await pruneMoneyJournals(db, { ledgerBatch: 3 });
    expect(second.ledgerEntries).toBe(2);
    expect(await ids("ledgerEntries")).toEqual([]);
  });

  it("batches money moves separately from ledger entries", async () => {
    const kind = "manufacturing.product.advertising";
    await db.collection("bankMoneyMoves").insertMany(
      [OLD - 2, OLD - 1, OLD].map((turn) => ({
        _id: `m${turn}`,
        kind,
        status: "applied",
        turn,
      })) as never
    );

    const result = await pruneMoneyJournals(db, { moneyMoveBatch: 2 });

    expect(result.bankMoneyMoves).toBe(2);
    expect(await ids("bankMoneyMoves")).toEqual([`m${OLD}`]);
  });

  it("compacts settled high-volume move receipts only after the safe replay window", async () => {
    const kind = "terena_background_cycle";
    const completedAt = new Date();
    await db.collection("bankMoneyMoves").insertMany([
      {
        _id: "old-settled",
        kind,
        status: "applied",
        turn: CURRENT_TURN - 30,
        projections: [{ collection: "characters" }],
        legs: [{ kind: "debit" }],
        projectionsCompletedAt: completedAt,
      },
      {
        _id: "recent-settled",
        kind,
        status: "applied",
        turn: CURRENT_TURN - 2,
        projections: [{ collection: "characters" }],
        legs: [{ kind: "debit" }],
        projectionsCompletedAt: completedAt,
      },
      {
        _id: "unfinished",
        kind,
        status: "applied",
        turn: CURRENT_TURN - 30,
        projections: [{ collection: "characters" }],
        legs: [{ kind: "debit" }],
      },
    ] as never);

    const result = await pruneMoneyJournals(db);

    expect(result.compactedMoneyMoves).toBe(1);
    const rows = await db.collection("bankMoneyMoves").find({}).toArray();
    const byId = new Map(rows.map((row) => [String(row._id), row]));
    expect(byId.get("old-settled")?.projections).toBeUndefined();
    expect(byId.get("old-settled")?.legs).toBeUndefined();
    expect(byId.get("old-settled")?.receiptCompactedAt).toBeInstanceOf(Date);
    expect(byId.get("old-settled")?.receiptCompacted).toBe(true);
    expect(byId.get("recent-settled")?.projections).toHaveLength(1);
    expect(byId.get("unfinished")?.projections).toHaveLength(1);
  });

  it("keeps authoritative stub fields that recovery and reconciliation read", async () => {
    const kind = "terena_background_cycle";
    await db.collection("bankMoneyMoves").insertOne({
      _id: "stub-check",
      kind,
      status: "applied",
      turn: CURRENT_TURN - 30,
      event: { kind: "terena.background", command: "background.cycle" },
      source: { collection: "treasury", id: "TER" },
      idempotencyKey: "background:TER:1",
      projections: [{ collection: "characters" }],
      legs: [{ kind: "credit", amount: 10 }],
      projectionsCompletedAt: new Date(),
    } as never);

    await pruneMoneyJournals(db);
    const stub = await db.collection("bankMoneyMoves").findOne({ _id: "stub-check" as never });
    expect(stub).toMatchObject({
      _id: "stub-check",
      kind,
      status: "applied",
      event: { kind: "terena.background", command: "background.cycle" },
      source: { collection: "treasury", id: "TER" },
      idempotencyKey: "background:TER:1",
      receiptCompacted: true,
    });
    expect(stub).not.toHaveProperty("projections");
    expect(stub).not.toHaveProperty("legs");

    const { recoverProjections } = await import("@/lib/banking/settlementJournal");
    const recovered = await recoverProjections(db, "stub-check");
    expect(recovered).toMatchObject({ status: "applied", newlyAppliedProjections: [] });
    const { resumeMoneyMove } = await import("@/lib/banking/moneyMove");
    expect(await resumeMoneyMove(db, "stub-check")).toMatchObject({
      status: "applied",
      applied: [],
    });
  });

  it("does nothing before the world is older than the window", async () => {
    await db
      .collection<{ _id: string }>("gameState")
      .updateOne({ _id: "current" }, { $set: { currentTurn: 10 } });
    await db.collection("ledgerEntries").insertOne({ _id: "early", turn: 1 } as never);

    const result = await pruneMoneyJournals(db);

    expect(result.ledgerEntries).toBe(0);
    expect(await ids("ledgerEntries")).toEqual(["early"]);
  });
  it("retains every pending supply plan part and never prunes unrelated source proofs", async () => {
    const phases = [
      "supply-agreement-cash",
      "supply-agreement-plan-chunk",
      "supply-agreement-projection",
    ];
    await db.collection("bankMoneyMoves").insertMany([
      ...phases.flatMap((phase) => [
        {
          _id: `done:${phase}`,
          kind: "turn-value-settlement",
          phase,
          status: "applied",
          turn: OLD,
          supplyProjectionsComplete: true,
        },
        {
          _id: `pending:${phase}`,
          kind: "turn-value-settlement",
          phase,
          status: "applied",
          turn: OLD,
        },
      ]),
      {
        _id: "other-source",
        kind: "turn-value-settlement",
        phase: "pension-payment",
        status: "applied",
        turn: OLD,
        supplyProjectionsComplete: true,
      },
    ] as never);
    expect((await pruneMoneyJournals(db)).bankMoneyMoves).toBe(3);
    expect(await ids("bankMoneyMoves")).toEqual(
      ["other-source", ...phases.map((phase) => `pending:${phase}`)].sort()
    );
  });
});
