import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { auditLog, candidacies, politicians, worldState } from "@lorsain/db/schema";
import { listNamedConstituencies } from "@lorsain/content/geographic-names";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { rejectIfSuspended } from "@/lib/account-gates";
import { readMeta } from "@lorsain/db/services/world-metadata";

/** Bounded local first-preference haircut when penalty is enabled (12%). */
const PENALTY_STRENGTH = 0.12;

/**
 * Relocation: updates home constituency only.
 * Does not transfer Assembly seats, alter candidacies, or change offices.
 * When world metadata.relocationPenaltyEnabled is true, attaches a bounded
 * support penalty for the next contest in the new home constituency.
 */
export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suspended = rejectIfSuspended(account);
  if (suspended) return suspended;

  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "Create a politician first" }, { status: 400 });

  let constituencyId = "";
  try {
    const body = await request.json();
    constituencyId = String(body?.homeConstituencyId ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const valid = listNamedConstituencies().some((c) => c.id === constituencyId);
  if (!valid) {
    return NextResponse.json({ error: "Unknown constituency" }, { status: 400 });
  }
  if (me.homeConstituencyId === constituencyId) {
    return NextResponse.json({ ok: true, unchanged: true });
  }

  const db = getDb();
  const ws = (await db.select().from(worldState).limit(1))[0];
  const meta = readMeta(ws?.metadata);
  const penaltyEnabled = meta.relocationPenaltyEnabled === true;

  // Eligibility: block only clear abuse cases  -  relocating into a district where the
  // player already has an open candidacy is fine (home change only). Never invent seats.
  const openCandidacies = await db
    .select({ electionId: candidacies.electionId })
    .from(candidacies)
    .where(and(eq(candidacies.politicianId, me.id), isNull(candidacies.withdrewAt)))
    .limit(20);
  void openCandidacies; // preserved; home change does not touch these rows

  const from = me.homeConstituencyId;
  const penaltyPayload = penaltyEnabled
    ? {
        constituencyId,
        strength: PENALTY_STRENGTH,
        appliedAt: new Date().toISOString(),
        clearsAfterResolvedElectionInConstituency: true,
      }
    : null;

  await db
    .update(politicians)
    .set({
      homeConstituencyId: constituencyId,
      relocationPenalty: penaltyPayload,
      updatedAt: new Date(),
    })
    .where(eq(politicians.id, me.id));

  await db.insert(auditLog).values({
    eventType: "politician.relocated",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: me.id,
    payload: {
      fromConstituencyId: from,
      toConstituencyId: constituencyId,
      penaltyApplied: Boolean(penaltyPayload),
      penaltyStrength: penaltyPayload?.strength ?? 0,
      openCandidaciesPreserved: openCandidacies.length,
    },
  });

  return NextResponse.json({
    ok: true,
    homeConstituencyId: constituencyId,
    penaltyApplied: Boolean(penaltyPayload),
    penaltyStrength: penaltyPayload?.strength ?? 0,
  });
}
