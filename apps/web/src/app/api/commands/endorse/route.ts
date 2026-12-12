import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { z } from "zod";
import { auditLog, politicalEndorsements, politicians, worldState } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { recordHumanNpcInteraction } from "@lorsain/db/services/npc-agents-authoritative";

const Body = z.object({
  toPoliticianId: z.string().uuid(),
  statement: z.string().trim().max(500).optional(),
  electionId: z.string().uuid().optional(),
  withdraw: z.boolean().optional(),
});

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!account.emailVerified) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  if (parsed.data.toPoliticianId === me.id) {
    return NextResponse.json({ error: "Cannot endorse yourself" }, { status: 400 });
  }

  const db = getDb();

  if (parsed.data.withdraw) {
    await db
      .update(politicalEndorsements)
      .set({ withdrawnAt: new Date() })
      .where(
        and(
          eq(politicalEndorsements.fromPoliticianId, me.id),
          eq(politicalEndorsements.toPoliticianId, parsed.data.toPoliticianId),
          isNull(politicalEndorsements.withdrawnAt),
        ),
      );
    await db.insert(auditLog).values({
      eventType: "endorsement_withdrawn",
      actorAccountId: account.id,
      targetEntity: "politician",
      targetId: parsed.data.toPoliticianId,
      payload: {},
    });
    return NextResponse.json({ ok: true, withdrawn: true });
  }

  // One active endorsement per pair
  const existing = await db
    .select()
    .from(politicalEndorsements)
    .where(
      and(
        eq(politicalEndorsements.fromPoliticianId, me.id),
        eq(politicalEndorsements.toPoliticianId, parsed.data.toPoliticianId),
        isNull(politicalEndorsements.withdrawnAt),
      ),
    )
    .limit(1);
  if (existing[0]) return NextResponse.json({ error: "Already endorsed" }, { status: 409 });

  const row = await db
    .insert(politicalEndorsements)
    .values({
      fromPoliticianId: me.id,
      toPoliticianId: parsed.data.toPoliticianId,
      statement: parsed.data.statement ?? null,
      electionId: parsed.data.electionId ?? null,
      context: parsed.data.electionId ? "election" : "general",
    })
    .returning({ id: politicalEndorsements.id });

  await db.insert(auditLog).values({
    eventType: "endorsement_created",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: parsed.data.toPoliticianId,
    payload: { endorsementId: row[0]?.id },
  });

  const [target] = await db
    .select({ isNpc: politicians.isNpc })
    .from(politicians)
    .where(eq(politicians.id, parsed.data.toPoliticianId))
    .limit(1);
  if (target?.isNpc) {
    const [ws] = await db.select({ gameDate: worldState.gameDate }).from(worldState).limit(1);
    await recordHumanNpcInteraction(db, {
      humanPoliticianId: me.id,
      npcPoliticianId: parsed.data.toPoliticianId,
      kind: "endorsement",
      summary: "Received a public endorsement from a human politician.",
      affinityDelta: 0.2,
      accountId: account.id,
      gameDate: ws?.gameDate ?? "2028-01-01",
    });
  }

  return NextResponse.json({ ok: true, id: row[0]?.id }, { status: 201 });
}
