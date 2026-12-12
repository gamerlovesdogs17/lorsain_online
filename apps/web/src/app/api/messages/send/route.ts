import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import { SendPrivateMessageSchema } from "@lorsain/types";
import {
  messages,
  notifications,
  politicianBlocks,
  politicians,
  accountOwnership,
} from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { WORLD_CONFIG } from "@lorsain/content/world-config";

const rate = new Map<string, number[]>();

function allowSend(politicianId: string) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const stamps = (rate.get(politicianId) ?? []).filter((t) => now - t < windowMs);
  if (stamps.length >= 60) {
    rate.set(politicianId, stamps);
    return false;
  }
  stamps.push(now);
  rate.set(politicianId, stamps);
  return true;
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suspended = rejectIfSuspended(account);
  if (suspended) return suspended;
  if (!account.emailVerified) {
    return NextResponse.json({ error: "Email verification required" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = SendPrivateMessageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", issues: parsed.error.flatten() }, { status: 400 });
  }

  const sender = await getOwnedPolitician(account.id);
  if (!sender) return NextResponse.json({ error: "No owned politician" }, { status: 403 });
  if (!allowSend(sender.id)) {
    return NextResponse.json({ error: "Message rate limit exceeded" }, { status: 429 });
  }
  if (parsed.data.recipientPoliticianId === sender.id) {
    return NextResponse.json({ error: "Cannot message yourself" }, { status: 400 });
  }

  const db = getDb();
  const recip = await db
    .select({ id: politicians.id })
    .from(politicians)
    .where(eq(politicians.id, parsed.data.recipientPoliticianId))
    .limit(1);
  if (!recip[0]) return NextResponse.json({ error: "Recipient not found" }, { status: 404 });

  const blocked = await db
    .select({ id: politicianBlocks.id })
    .from(politicianBlocks)
    .where(
      and(
        eq(politicianBlocks.blockerPoliticianId, recip[0].id),
        eq(politicianBlocks.blockedPoliticianId, sender.id),
      ),
    )
    .limit(1);
  if (blocked[0]) {
    return NextResponse.json({ error: "Cannot message this politician" }, { status: 403 });
  }

  if (parsed.data.body.length > WORLD_CONFIG.communication.maxMessageBodyChars) {
    return NextResponse.json({ error: "Message too long" }, { status: 400 });
  }

  const inserted = await db
    .insert(messages)
    .values({
      senderId: sender.id,
      recipientId: recip[0].id,
      subject: parsed.data.subject ?? null,
      body: parsed.data.body,
      channel: parsed.data.channel,
    })
    .returning({ id: messages.id, sentAt: messages.sentAt });

  // Notify recipient account owners (humans only)
  const owners = await db
    .select({ accountId: accountOwnership.accountId })
    .from(accountOwnership)
    .where(eq(accountOwnership.politicianId, recip[0].id));
  for (const o of owners) {
    await db.insert(notifications).values({
      accountId: o.accountId,
      type: "private_message",
      payload: {
        messageId: inserted[0]?.id,
        fromPoliticianId: sender.id,
        fromName: sender.fullName,
        channel: parsed.data.channel,
      },
    });
  }

  return NextResponse.json({ ok: true, message: inserted[0] }, { status: 201 });
}
