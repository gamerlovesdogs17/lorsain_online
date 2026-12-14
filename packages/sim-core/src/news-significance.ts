/**
 * Political news significance ranking and dedupe keys.
 * Translates audit-style events into editorial priority — not a raw log dump.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0 (mediaEditorial conceptual patterns)
 */

export type NewsSignificanceBand = "major" | "notable" | "routine" | "noise";

const WEIGHTS: Record<string, number> = {
  "election.resolved": 100,
  "legislature.bill_enacted": 92,
  "constitution.amendment_enacted": 95,
  "party.leadership_changed": 88,
  "leadership_contest_resolved": 85,
  "executive.minister_appointed": 80,
  "candidacy.filed": 70,
  "npc.career_filing": 68,
  "legislature.bill_introduced": 65,
  "opposition.agenda_refreshed": 60,
  "government.agenda_refreshed": 60,
  "npc.endorsement": 55,
  "endorsement_created": 55,
  "npc.commitment_request": 50,
  "executive.ministerial_directive": 48,
  "statement_published": 40,
  "political.organizing": 35,
  "faction_joined": 30,
  "politician.relocated": 28,
};

export function newsEventWeight(eventType: string): number {
  return WEIGHTS[eventType] ?? 15;
}

export function newsSignificanceBand(eventType: string): NewsSignificanceBand {
  const w = newsEventWeight(eventType);
  if (w >= 85) return "major";
  if (w >= 55) return "notable";
  if (w >= 30) return "routine";
  return "noise";
}

/** Drop trivial noise below this weight from public feeds. */
export const NEWS_FEED_MIN_WEIGHT = 30;

export function shouldPublishNewsEvent(eventType: string): boolean {
  return newsEventWeight(eventType) >= NEWS_FEED_MIN_WEIGHT;
}

/**
 * Dedupe key: same event family + subject within a coarse bucket.
 * Callers supply subjectId (bill, election, politician) when available.
 */
export function newsDedupeKey(
  eventType: string,
  subjectId: string | null | undefined,
  tickOrDayBucket: string | number,
): string {
  return `${eventType}:${subjectId ?? "_"}:${tickOrDayBucket}`;
}

export function rankNewsCandidates<T extends { eventType: string; createdAt?: Date | string }>(
  rows: T[],
): T[] {
  return [...rows].sort((a, b) => {
    const dw = newsEventWeight(b.eventType) - newsEventWeight(a.eventType);
    if (dw !== 0) return dw;
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tb - ta;
  });
}
