/**
 * Pure predicates for audited NPC / seed bill cleanup.
 * Never matches enacted laws. Never matches human-sponsored bills.
 */
export type CleanupBillCandidate = {
  id: string;
  title: string;
  status: string;
  isNpcSponsor: boolean;
  metadata: Record<string, unknown> | null | undefined;
};

export function isPlaceholderNpcBill(bill: CleanupBillCandidate): boolean {
  if (bill.status === "enacted") return false;
  if (!bill.isNpcSponsor) return false;
  const meta = bill.metadata && typeof bill.metadata === "object" ? bill.metadata : {};
  if (meta.provenance === "npc_placeholder" || meta.npcSeed === true || meta.npcSeed === "true") {
    return true;
  }
  if (/^NPC Legislative Priority/i.test(bill.title)) return true;
  return false;
}

export function selectPlaceholderNpcBills(bills: CleanupBillCandidate[]): CleanupBillCandidate[] {
  return bills.filter(isPlaceholderNpcBill);
}
