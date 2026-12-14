/**
 * Authoritative interest-group endorsements and tick evaluations.
 * Catalogue-backed (ig_*); records persist for campaigns / news / dossiers.
 */
import { and, eq, isNull } from "drizzle-orm";
import {
  evaluateInterestGroupEndorsement,
  INTEREST_GROUPS,
  interestGroupById,
  interestGroupEndorsementIntensityBonus,
  interestGroupLegislativeResponse,
  standingRecognitionScore,
  type PoliticalStanding,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  auditLog,
  interestGroupEndorsements,
  politicianPoliticalStanding,
  politicians,
} from "../schema";
import { resolvePoliticianIdeology } from "./ideology-resolution";
import { getPoliticalStanding } from "./political-organizing-authoritative";

export type RequestInterestGroupEndorsementOpts = {
  accountId: string;
  politicianId: string;
  groupId: string;
  electionId?: string | null;
};

function stancesFromIdeology(ideo: {
  positions?: Record<string, number> | null;
}): Record<string, number> {
  const issues = ideo.positions ?? {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(issues)) {
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

/** Player-initiated endorsement request (bounded; not farmable forever). */
export async function requestInterestGroupEndorsement(
  db: Database,
  opts: RequestInterestGroupEndorsementOpts,
): Promise<
  | {
      ok: true;
      accepted: boolean;
      reason: string;
      alignment: number;
      intensityBonus: number;
    }
  | { ok: false; error: string }
> {
  const group = interestGroupById(opts.groupId);
  if (!group) return { ok: false, error: "Unknown interest group." };

  const [pol] = await db
    .select({ id: politicians.id })
    .from(politicians)
    .where(eq(politicians.id, opts.politicianId))
    .limit(1);
  if (!pol) return { ok: false, error: "Politician not found." };

  const electionKey = opts.electionId ?? null;
  const existing = await db
    .select()
    .from(interestGroupEndorsements)
    .where(
      and(
        eq(interestGroupEndorsements.groupId, opts.groupId),
        eq(interestGroupEndorsements.politicianId, opts.politicianId),
        electionKey
          ? eq(interestGroupEndorsements.electionId, electionKey)
          : isNull(interestGroupEndorsements.electionId),
        isNull(interestGroupEndorsements.withdrawnAt),
      ),
    )
    .limit(1);
  if (existing[0]) {
    return {
      ok: true,
      accepted: existing[0].status === "endorsed",
      reason: "already_recorded",
      alignment: Number(existing[0].alignment),
      intensityBonus: 1,
    };
  }

  const ideo = await resolvePoliticianIdeology(db, opts.politicianId);
  const stances = stancesFromIdeology(ideo);
  const standing = await getPoliticalStanding(db, opts.politicianId);
  const recognition = standingRecognitionScore(standing as PoliticalStanding);
  // Slightly lower threshold when the politician has built recognition.
  const threshold = Math.max(0.42, 0.58 - recognition * 0.12);
  const decision = evaluateInterestGroupEndorsement(opts.groupId, stances, {
    threshold,
  });
  const status = decision.accept ? "endorsed" : "declined";
  const intensityBonus = decision.accept
    ? interestGroupEndorsementIntensityBonus(group, Math.max(0, decision.alignment))
    : 1;

  await db.insert(interestGroupEndorsements).values({
    groupId: opts.groupId,
    politicianId: opts.politicianId,
    electionId: electionKey,
    status,
    alignment: String(decision.alignment),
    reason: decision.reason,
  });

  await db.insert(auditLog).values({
    eventType: "interest_group.endorsement",
    actorAccountId: opts.accountId,
    targetEntity: "politician",
    targetId: opts.politicianId,
    payload: {
      groupId: opts.groupId,
      groupName: group.name,
      status,
      alignment: decision.alignment,
      reason: decision.reason,
      electionId: electionKey,
      intensityBonus,
      recognition,
    },
  });

  return {
    ok: true,
    accepted: decision.accept,
    reason: decision.reason,
    alignment: decision.alignment,
    intensityBonus,
  };
}

/** Autonomous NPC tick: evaluate a handful of high-influence groups for officeholders. */
export async function runInterestGroupTickPass(
  db: Database,
  opts?: { limit?: number },
): Promise<{ evaluated: number; endorsed: number }> {
  const limit = opts?.limit ?? 8;
  const pols = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
    })
    .from(politicians)
    .where(eq(politicians.isNpc, true))
    .limit(40);

  let evaluated = 0;
  let endorsed = 0;
  const groups = [...INTEREST_GROUPS].sort(
    (a, b) => b.influenceWeight - a.influenceWeight,
  );

  for (const pol of pols) {
    if (evaluated >= limit) break;
    const ideo = await resolvePoliticianIdeology(db, pol.id);
    const stances = stancesFromIdeology(ideo);
    // Skip NPCs with no set issue evidence — avoid indifferent spam.
    if (Object.keys(stances).length < 1) continue;

    const standingRows = await db
      .select()
      .from(politicianPoliticalStanding)
      .where(eq(politicianPoliticalStanding.politicianId, pol.id))
      .limit(1);
    const recognition = standingRows[0]
      ? standingRecognitionScore({
          publicRecognition: Number(standingRows[0].publicRecognition),
          constituencyFamiliarity: Number(standingRows[0].constituencyFamiliarity),
          partyInfluence: Number(standingRows[0].partyInfluence),
        })
      : 0.2;
    const threshold = Math.max(0.4, 0.55 - recognition * 0.12);

    for (const group of groups.slice(0, 3)) {
      if (evaluated >= limit) break;
      const existing = await db
        .select({ id: interestGroupEndorsements.id })
        .from(interestGroupEndorsements)
        .where(
          and(
            eq(interestGroupEndorsements.groupId, group.id),
            eq(interestGroupEndorsements.politicianId, pol.id),
            isNull(interestGroupEndorsements.electionId),
            isNull(interestGroupEndorsements.withdrawnAt),
          ),
        )
        .limit(1);
      if (existing[0]) continue;

      const decision = evaluateInterestGroupEndorsement(group.id, stances, {
        threshold,
      });
      evaluated += 1;
      if (!decision.accept) continue;

      await db.insert(interestGroupEndorsements).values({
        groupId: group.id,
        politicianId: pol.id,
        electionId: null,
        status: "endorsed",
        alignment: String(decision.alignment),
        reason: decision.reason,
      });
      await db.insert(auditLog).values({
        eventType: "interest_group.npc_endorsement",
        targetEntity: "politician",
        targetId: pol.id,
        payload: {
          groupId: group.id,
          groupName: group.name,
          alignment: decision.alignment,
          reason: decision.reason,
        },
      });
      endorsed += 1;
    }
  }

  return { evaluated, endorsed };
}

/** Active IG endorsement intensity multiplier for a candidacy. */
export async function interestGroupCampaignIntensityMul(
  db: Database,
  politicianId: string,
  electionId?: string | null,
): Promise<number> {
  const rows = await db
    .select()
    .from(interestGroupEndorsements)
    .where(
      and(
        eq(interestGroupEndorsements.politicianId, politicianId),
        eq(interestGroupEndorsements.status, "endorsed"),
        isNull(interestGroupEndorsements.withdrawnAt),
      ),
    );
  let mul = 1;
  for (const row of rows) {
    if (electionId && row.electionId && row.electionId !== electionId) continue;
    const group = interestGroupById(row.groupId);
    if (!group) continue;
    mul *= interestGroupEndorsementIntensityBonus(group, Number(row.alignment));
  }
  return Number(Math.min(1.25, mul).toFixed(3));
}

export async function listInterestGroupEndorsements(
  db: Database,
  politicianId: string,
) {
  return db
    .select()
    .from(interestGroupEndorsements)
    .where(
      and(
        eq(interestGroupEndorsements.politicianId, politicianId),
        isNull(interestGroupEndorsements.withdrawnAt),
      ),
    );
}

export { interestGroupLegislativeResponse };
