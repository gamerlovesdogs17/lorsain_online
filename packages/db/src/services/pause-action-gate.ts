/**
 * Competitive political actions blocked while the world is paused or still
 * awaiting official launch. Registration, character creation, communications,
 * browsing, admin, and preparatory contest setup remain allowed.
 */
import { getWorldTiming } from "./world-timing-authoritative";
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
  "request_endorsement",
  "request_commitment",
  "endorse_politician",
  "party_leadership_action",
  "ministerial_directive",
]);

export function isCompetitiveActionBlockedWhilePaused(action: string): boolean {
  return BLOCKED_WHILE_PAUSED.has(action);
}

export async function assertNotPausedForCompetitiveAction(
  db: Database,
  action: string,
): Promise<{ ok: true } | { ok: false; error: string; reason?: "paused" | "awaiting_launch" }> {
  if (!isCompetitiveActionBlockedWhilePaused(action)) return { ok: true };
  const timing = await getWorldTiming(db);
  if (timing.lifecycleStatus === "awaiting_launch") {
    return {
      ok: false,
      reason: "awaiting_launch",
      error:
        "Competitive political actions are suspended until the world is officially launched. You may still register, create a character, communicate, browse, and prepare contests.",
    };
  }
  if (timing.paused || timing.lifecycleStatus === "paused") {
    return {
      ok: false,
      reason: "paused",
      error:
        "Competitive political actions are suspended while the world is paused. You may still register, create a character, communicate, and browse.",
    };
  }
  return { ok: true };
}
