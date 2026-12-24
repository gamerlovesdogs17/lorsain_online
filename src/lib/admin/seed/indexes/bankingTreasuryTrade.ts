/** Index specification shared by bootstrap seeding and the startup migration. */
export const BANK_TREASURY_TRADES_INDEX = {
  collection: "bankTreasuryTrades",
  keys: { status: 1, createdAt: 1, _id: 1 },
  options: { name: "bankTreasuryTrades_status_createdAt_id", background: true },
} as const;
