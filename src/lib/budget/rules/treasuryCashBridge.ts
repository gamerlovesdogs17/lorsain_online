export interface TreasuryCashMovement {
  source: string;
  amountLocal: number;
}

/** Cash movements exclude accruals and proceeds routed directly to claim escrow. */
export function treasuryCashBridge(input: {
  openingCashLocal: number;
  closingCashLocal: number;
  movements: readonly TreasuryCashMovement[];
}) {
  if (
    !Number.isFinite(input.openingCashLocal) ||
    !Number.isFinite(input.closingCashLocal) ||
    input.movements.some((row) => !row.source || !Number.isFinite(row.amountLocal))
  )
    throw new Error("Invalid treasury cash bridge");
  const bySource = new Map<string, number>();
  for (const row of input.movements)
    bySource.set(row.source, (bySource.get(row.source) ?? 0) + row.amountLocal);
  const rows = [...bySource].map(([source, amountLocal]) => ({ source, amountLocal }));
  const movementLocal = rows.reduce((sum, row) => sum + row.amountLocal, 0);
  const expectedClosingLocal = input.openingCashLocal + movementLocal;
  const unexplainedLocal = input.closingCashLocal - expectedClosingLocal;
  if (
    !Number.isFinite(movementLocal) ||
    !Number.isFinite(expectedClosingLocal) ||
    !Number.isFinite(unexplainedLocal) ||
    rows.some((row) => !Number.isFinite(row.amountLocal))
  )
    throw new Error("Treasury cash bridge exceeds finite arithmetic");
  const toleranceLocal = Math.max(
    0.000001,
    Number.EPSILON *
      16 *
      Math.max(
        Math.abs(input.openingCashLocal),
        Math.abs(input.closingCashLocal),
        ...rows.map((row) => Math.abs(row.amountLocal))
      )
  );
  return {
    openingCashLocal: input.openingCashLocal,
    closingCashLocal: input.closingCashLocal,
    rows,
    movementLocal,
    expectedClosingLocal,
    unexplainedLocal,
    toleranceLocal,
    reconciled: Math.abs(unexplainedLocal) <= toleranceLocal,
  };
}

export function sovereignClaimCashShortfall(input: {
  amountLocal: number;
  escrowLocal: number;
  paid?: boolean;
}) {
  if (
    !Number.isFinite(input.amountLocal) ||
    input.amountLocal < 0 ||
    !Number.isFinite(input.escrowLocal) ||
    input.escrowLocal < 0 ||
    input.escrowLocal > input.amountLocal
  )
    throw new Error("Invalid sovereign maturity claim");
  return input.paid ? 0 : input.amountLocal - input.escrowLocal;
}
