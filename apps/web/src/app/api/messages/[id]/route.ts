import { NextResponse } from "next/server";
import { and, alias, asc, eq, or } from "@lorsain/db/drizzle";
import { messages, politicians } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const db = getDb();
  const sender = alias(politicians, "sender");
  const recipient = alias(politicians, "recipient");
  const rows = await db
    .select({
      id: messages.id,
      subject: messages.subject,
      body: messages.body,
      channel: messages.channel,
      sentAt: messages.sentAt,
      readAt: messages.readAt,
      senderId: messages.senderId,
      recipientId: messages.recipientId,
      senderName: sender.fullName,
      senderSlug: sender.slug,
      recipientName: recipient.fullName,
      recipientSlug: recipient.slug,
    })
    .from(messages)
    .innerJoin(sender, eq(messages.senderId, sender.id))
    .innerJoin(recipient, eq(messages.recipientId, recipient.id))
    .where(
      and(
        eq(messages.id, id),
        or(eq(messages.senderId, me.id), eq(messages.recipientId, me.id)),
      ),
    )
    .limit(1);

  const msg = rows[0];
  if (!msg) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (msg.recipientId === me.id && !msg.readAt) {
    await db.update(messages).set({ readAt: new Date() }).where(eq(messages.id, id));
    msg.readAt = new Date();
  }

  // Thread: other messages between the same pair (paginated small)
  const thread = await db
    .select({
      id: messages.id,
      body: messages.body,
      channel: messages.channel,
      sentAt: messages.sentAt,
      senderId: messages.senderId,
      subject: messages.subject,
    })
    .from(messages)
    .where(
      and(
        or(
          and(eq(messages.senderId, msg.senderId), eq(messages.recipientId, msg.recipientId)),
          and(eq(messages.senderId, msg.recipientId), eq(messages.recipientId, msg.senderId)),
        ),
      ),
    )
    .orderBy(asc(messages.sentAt))
    .limit(50);

  const otherId = msg.senderId === me.id ? msg.recipientId : msg.senderId;
  return NextResponse.json({
    message: msg,
    thread,
    meId: me.id,
    otherPoliticianId: otherId,
  });
}
