import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import { z } from "zod";
import { auditLog, politicianBlocks, politicianMutes } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";

const Body = z.object({
  politicianId: z.string().uuid(),
  action: z.enum(["block", "unblock", "mute", "unmute"]),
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
  if (parsed.data.politicianId === me.id) {
    return NextResponse.json({ error: "Invalid target" }, { status: 400 });
  }

  const db = getDb();
  const { action, politicianId } = parsed.data;

  if (action === "block") {
    const exists = await db
      .select({ id: politicianBlocks.id })
      .from(politicianBlocks)
      .where(
        and(
          eq(politicianBlocks.blockerPoliticianId, me.id),
          eq(politicianBlocks.blockedPoliticianId, politicianId),
        ),
      )
      .limit(1);
    if (!exists[0]) {
      await db.insert(politicianBlocks).values({
        blockerPoliticianId: me.id,
        blockedPoliticianId: politicianId,
      });
    }
  } else if (action === "unblock") {
    await db
      .delete(politicianBlocks)
      .where(
        and(
          eq(politicianBlocks.blockerPoliticianId, me.id),
          eq(politicianBlocks.blockedPoliticianId, politicianId),
        ),
      );
  } else if (action === "mute") {
    const exists = await db
      .select({ id: politicianMutes.id })
      .from(politicianMutes)
      .where(
        and(
          eq(politicianMutes.muterPoliticianId, me.id),
          eq(politicianMutes.mutedPoliticianId, politicianId),
        ),
      )
      .limit(1);
    if (!exists[0]) {
      await db.insert(politicianMutes).values({
        muterPoliticianId: me.id,
        mutedPoliticianId: politicianId,
      });
    }
  } else {
    await db
      .delete(politicianMutes)
      .where(
        and(
          eq(politicianMutes.muterPoliticianId, me.id),
          eq(politicianMutes.mutedPoliticianId, politicianId),
        ),
      );
  }

  await db.insert(auditLog).values({
    eventType: `politician_${action}`,
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: politicianId,
    payload: {},
  });

  // Blocks/mutes never alter election eligibility, nominations, or tallies.
  return NextResponse.json({ ok: true, action });
}
