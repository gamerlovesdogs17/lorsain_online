import { NextResponse } from "next/server";
import { and, alias, desc, eq, or, sql } from "@lorsain/db/drizzle";
import { messages, politicianMutes, politicians } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { WORLD_CONFIG } from "@lorsain/content/world-config";

export async function GET(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;

  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const url = new URL(request.url);
  const cursor = url.searchParams.get("cursor");
  const limit = Math.min(
    WORLD_CONFIG.communication.maxListPageSize,
    Math.max(1, Number(url.searchParams.get("limit") ?? 30)),
  );

  const db = getDb();
  const sender = alias(politicians, "sender");
  const recipient = alias(politicians, "recipient");

  const muted = await db
    .select({ id: politicianMutes.mutedPoliticianId })
    .from(politicianMutes)
    .where(eq(politicianMutes.muterPoliticianId, me.id));
  const mutedIds = new Set(muted.map((m) => m.id));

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
        or(eq(messages.senderId, me.id), eq(messages.recipientId, me.id)),
        eq(messages.deletedByRecipient, false),
        cursor ? sql`${messages.sentAt} < ${new Date(cursor)}` : sql`true`,
      ),
    )
    .orderBy(desc(messages.sentAt))
    .limit(limit + 1);

  // Mute hides inbound messages in the inbox UI only  -  does not alter elections or institutional mail.
  const filtered = rows.filter((m) => !(m.recipientId === me.id && mutedIds.has(m.senderId)));
  const page = filtered.slice(0, limit);
  const nextCursor =
    rows.length > limit ? page[page.length - 1]?.sentAt?.toISOString() ?? null : null;

  const { getApprovedPortraitUrls } = await import("@/lib/portraits-batch");
  const portraitIds = page.flatMap((m) => [m.senderId, m.recipientId]);
  const portraits = await getApprovedPortraitUrls(portraitIds, { variant: "80w" });

  return NextResponse.json({
    messages: page.map((m) => ({
      ...m,
      preview: m.body.slice(0, 140),
      body: undefined,
      direction: m.senderId === me.id ? "out" : "in",
      unread: m.recipientId === me.id && !m.readAt,
      senderPortraitUrl: portraits.get(m.senderId) ?? null,
      recipientPortraitUrl: portraits.get(m.recipientId) ?? null,
    })),
    nextCursor,
  });
}
