/**
 * Competitive political actions blocked while the world is paused.
 * Registration, character creation, communications, browsing, and admin remain allowed.
 */
import { isWorldPaused } from "./world-timing-authoritative";
import type { Database } from "../index";

const BLOCKED_WHILE_PAUSED = new Set([
  "introduce_bill",
  "amend_bill",
  "cast_legislative_ballot",
  "open_legislative_vote",
  "schedule_floor",
  "presidential_review",
  "campaign_action",
  "file_candidacy",
  "cast_election_ballot",
  "cabinet_appoint",
  "cabinet_dismiss",
  "ministerial_censure",
  "court_nominate",
  "propose_constitutional_amendment",
  "provincial_ratify",
  "whip_instruction",
  "party_leadership_contest",
  "institutional_ballot",
]);

export function isCompetitiveActionBlockedWhilePaused(action: string): boolean {
  return BLOCKED_WHILE_PAUSED.has(action);
}

export async function assertNotPausedForCompetitiveAction(
  db: Database,
  action: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isCompetitiveActionBlockedWhilePaused(action)) return { ok: true };
  if (await isWorldPaused(db)) {
    return {
      ok: false,
      error:
        "Competitive political actions are suspended while the world is paused. You may still register, create a character, communicate, and browse.",
    };
  }
  return { ok: true };
}
