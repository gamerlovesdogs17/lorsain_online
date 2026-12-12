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
  if (/^NPC Priority Act/i.test(bill.title)) return true;
  return false;
}

/** Chamber / QA surfaces: hide fixture and integrity-test bills from ordinary players. */
export function isNonReleaseBillTitle(title: string, shortCode?: string | null): boolean {
  if (/fixture/i.test(title)) return true;
  if (/\b(integrity|load[- ]?test|concurrency)\b/i.test(title)) return true;
  if (/human president gate/i.test(title)) return true;
  if (/concurrent presidential race/i.test(title)) return true;
  if (/gate act$/i.test(title)) return true;
  if (/phase\s*6\.\d/i.test(title)) return true;
  if (shortCode && /^B-(RORAMPRE|CONCURRE|FAILEDPS|HUMANPRE)/i.test(shortCode)) return true;
  if (shortCode && /^P6\d[-_]/i.test(shortCode)) return true;
  return false;
}

export function selectPlaceholderNpcBills(bills: CleanupBillCandidate[]): CleanupBillCandidate[] {
  return bills.filter(isPlaceholderNpcBill);
}
