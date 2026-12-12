import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import { z } from "zod";
import { auditLog, politicianMutes } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";

const Body = z.object({
  politicianId: z.string().uuid(),
  unmute: z.boolean().optional(),
});

/** Mute hides messages in the inbox UI; does not alter elections or institutional obligations. */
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
  if (parsed.data.politicianId === me.id) {
    return NextResponse.json({ error: "Cannot mute yourself" }, { status: 400 });
  }

  const db = getDb();
  if (parsed.data.unmute) {
    await db
      .delete(politicianMutes)
      .where(
        and(
          eq(politicianMutes.muterPoliticianId, me.id),
          eq(politicianMutes.mutedPoliticianId, parsed.data.politicianId),
        ),
      );
    return NextResponse.json({ ok: true, unmuted: true });
  }

  const exists = await db
    .select({ id: politicianMutes.id })
    .from(politicianMutes)
    .where(
      and(
        eq(politicianMutes.muterPoliticianId, me.id),
        eq(politicianMutes.mutedPoliticianId, parsed.data.politicianId),
      ),
    )
    .limit(1);
  if (!exists[0]) {
    await db.insert(politicianMutes).values({
      muterPoliticianId: me.id,
      mutedPoliticianId: parsed.data.politicianId,
    });
  }

  await db.insert(auditLog).values({
    eventType: "politician_muted",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: parsed.data.politicianId,
    payload: {},
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
