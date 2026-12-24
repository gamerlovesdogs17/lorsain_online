import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPruneMoneyJournals, mockPruneProducerReceipts } = vi.hoisted(() => ({
  mockPruneMoneyJournals: vi.fn(),
  mockPruneProducerReceipts: vi.fn(),
}));

vi.mock("./moneyJournalPrune", () => ({ pruneMoneyJournals: mockPruneMoneyJournals }));
vi.mock("./producerReceiptPrune", () => ({ pruneProducerReceipts: mockPruneProducerReceipts }));

import { drainRetentionBacklog } from "./maintenance";

const emptyMoney = {
  cutoff: 0,
  ledgerCutoff: 0,
  ledgerEntries: 0,
  bankMoneyMoves: 0,
  compactedMoneyMoves: 0,
};
const emptyReceipts = { cutoff: 0, prunedTurns: 0, deletedChunks: 0 };

describe("drainRetentionBacklog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("repeats bounded batches until both journals are idle", async () => {
    mockPruneMoneyJournals
      .mockResolvedValueOnce({ ...emptyMoney, ledgerEntries: 5000, compactedMoneyMoves: 25 })
      .mockResolvedValueOnce({ ...emptyMoney, ledgerEntries: 120, compactedMoneyMoves: 3 })
      .mockResolvedValueOnce(emptyMoney);
    mockPruneProducerReceipts
      .mockResolvedValueOnce({ ...emptyReceipts, prunedTurns: 20 })
      .mockResolvedValueOnce({ ...emptyReceipts, deletedChunks: 500 })
      .mockResolvedValueOnce(emptyReceipts);
    const result = await drainRetentionBacklog({} as never, {
      maxMoneyPasses: 10,
      maxReceiptPasses: 10,
    });
    expect(result).toMatchObject({
      moneyPasses: 3,
      ledgerEntries: 5120,
      compactedMoneyMoves: 28,
      receiptPasses: 3,
      prunedTurns: 20,
      deletedChunks: 500,
      drained: true,
    });
  });

  it("stops and reports not drained when a turn holds the processing lock", async () => {
    mockPruneMoneyJournals.mockResolvedValueOnce({
      ...emptyMoney,
      skipped: "turn-processing",
    });
    const result = await drainRetentionBacklog({} as never);
    expect(result.drained).toBe(false);
    expect(result.skipped).toBe("turn-processing");
    expect(mockPruneProducerReceipts).not.toHaveBeenCalled();
  });

  it("reports not drained when a pass cap is reached", async () => {
    mockPruneMoneyJournals.mockResolvedValue({
      ...emptyMoney,
      ledgerEntries: 5000,
    });
    mockPruneProducerReceipts.mockResolvedValue(emptyReceipts);
    const result = await drainRetentionBacklog({} as never, {
      maxMoneyPasses: 2,
      maxReceiptPasses: 1,
    });
    expect(result).toMatchObject({ moneyPasses: 2, receiptPasses: 1, drained: false });
  });
});
