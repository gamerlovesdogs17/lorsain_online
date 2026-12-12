import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { z } from "zod";
import { auditLog, politicalAlliances } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";

const Body = z.object({
  withPoliticianId: z.string().uuid(),
  label: z.string().trim().max(120).optional(),
  end: z.boolean().optional(),
});

/** Public political alliances  -  human-declared, not NPC affinity scores. */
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
  if (parsed.data.withPoliticianId === me.id) {
    return NextResponse.json({ error: "Cannot ally with yourself" }, { status: 400 });
  }

  const db = getDb();
  const a = me.id < parsed.data.withPoliticianId ? me.id : parsed.data.withPoliticianId;
  const b = me.id < parsed.data.withPoliticianId ? parsed.data.withPoliticianId : me.id;

  if (parsed.data.end) {
    await db
      .update(politicalAlliances)
      .set({ endedAt: new Date() })
      .where(
        and(
          eq(politicalAlliances.politicianAId, a),
          eq(politicalAlliances.politicianBId, b),
          isNull(politicalAlliances.endedAt),
        ),
      );
    await db.insert(auditLog).values({
      eventType: "alliance_ended",
      actorAccountId: account.id,
      targetEntity: "politician",
      targetId: parsed.data.withPoliticianId,
      payload: {},
    });
    return NextResponse.json({ ok: true, ended: true });
  }

  const existing = await db
    .select()
    .from(politicalAlliances)
    .where(
      and(
        eq(politicalAlliances.politicianAId, a),
        eq(politicalAlliances.politicianBId, b),
        isNull(politicalAlliances.endedAt),
      ),
    )
    .limit(1);
  if (existing[0]) return NextResponse.json({ error: "Alliance already exists" }, { status: 409 });

  const row = await db
    .insert(politicalAlliances)
    .values({
      politicianAId: a,
      politicianBId: b,
      label: parsed.data.label ?? "Working alliance",
    })
    .returning({ id: politicalAlliances.id });

  await db.insert(auditLog).values({
    eventType: "alliance_created",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: parsed.data.withPoliticianId,
    payload: { allianceId: row[0]?.id },
  });

  return NextResponse.json({ ok: true, id: row[0]?.id }, { status: 201 });
}
