import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { auditLog, politicians } from "@lorsain/db/schema";
import { listNamedConstituencies } from "@lorsain/content/geographic-names";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { rejectIfSuspended } from "@/lib/account-gates";

/**
 * Relocation: updates home constituency only.
 * Does not transfer Assembly seats, create dual candidacies, or bypass eligibility.
 * Electoral support penalty is disabled by default (no penalty applied here).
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

  const from = me.homeConstituencyId;
  const db = getDb();
  await db
    .update(politicians)
    .set({ homeConstituencyId: constituencyId, updatedAt: new Date() })
    .where(eq(politicians.id, me.id));

  await db.insert(auditLog).values({
    eventType: "politician.relocated",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: me.id,
    payload: {
      fromConstituencyId: from,
      toConstituencyId: constituencyId,
      penaltyApplied: false,
    },
  });

  return NextResponse.json({ ok: true, homeConstituencyId: constituencyId, penaltyApplied: false });
}
