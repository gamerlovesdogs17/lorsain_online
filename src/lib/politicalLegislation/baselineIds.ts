import { ObjectId } from "mongodb";

/**
 * Deterministic per-law ObjectId so baseline reseeding is idempotent (mirrors
 * the SEED_BILL_ID pattern in budgets.ts). 12-byte hex derived from the law id.
 */
export function baselineEnactedLawId(lawId: string): ObjectId {
  let hash = 0;
  for (let i = 0; i < lawId.length; i++) {
    hash = (hash * 31 + lawId.charCodeAt(i)) >>> 0;
  }
  const hex = hash.toString(16).padStart(8, "0");
  return new ObjectId(`60b15e11${hex}00000000`.slice(0, 24));
}
