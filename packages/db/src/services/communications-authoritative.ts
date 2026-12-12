/**
 * Phase 4 — Group threads, press conferences, notifications.
 * Respects blocks/mutes. Max participants from WORLD_CONFIG (default 20).
 */
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import type { Database } from "../index";
import {
  accountOwnership,
  messageThreadParticipants,
  messageThreads,
  notifications,
  politicianBlocks,
  politicianMutes,
  politicians,
  threadMessages,
  type CommunicationChannel,
  type ThreadKind,
} from "../schema";

export type CommsDb = Database;

const MAX_PARTICIPANTS = WORLD_CONFIG.communication.maxThreadParticipants;
const MAX_BODY = WORLD_CONFIG.communication.maxMessageBodyChars;

export class CommunicationsError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "not_found"
      | "forbidden"
      | "validation"
      | "blocked"
      | "closed"
      | "capacity" = "validation",
  ) {
    super(message);
    this.name = "CommunicationsError";
  }
}

export async function notifyAccount(
  db: CommsDb,
  opts: { accountId: string; type: string; payload?: Record<string, unknown> },
): Promise<{ id: string }> {
  const [row] = await db
    .insert(notifications)
    .values({
      accountId: opts.accountId,
      type: opts.type,
      payload: opts.payload ?? {},
    })
    .returning({ id: notifications.id });
  return { id: row!.id };
}

async function notifyPoliticianOwners(
  db: CommsDb,
  politicianIds: string[],
  type: string,
  payload: Record<string, unknown>,
  excludePoliticianId?: string,
) {
  const ids = [...new Set(politicianIds.filter((id) => id !== excludePoliticianId))];
  if (ids.length === 0) return;
  const owners = await db
    .select({ accountId: accountOwnership.accountId, politicianId: accountOwnership.politicianId })
    .from(accountOwnership)
    .where(and(inArray(accountOwnership.politicianId, ids), isNull(accountOwnership.releasedAt)));
  for (const o of owners) {
    await notifyAccount(db, { accountId: o.accountId, type, payload: { ...payload, politicianId: o.politicianId } });
  }
}

/** True if either direction has a block between the two politicians. */
export async function isBlockedPair(
  db: CommsDb,
  a: string,
  b: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: politicianBlocks.id })
    .from(politicianBlocks)
    .where(
      sql`(
        (${politicianBlocks.blockerPoliticianId} = ${a} AND ${politicianBlocks.blockedPoliticianId} = ${b})
        OR
        (${politicianBlocks.blockerPoliticianId} = ${b} AND ${politicianBlocks.blockedPoliticianId} = ${a})
      )`,
    )
    .limit(1);
  return Boolean(rows[0]);
}

export async function isMutedBy(
  db: CommsDb,
  muterPoliticianId: string,
  mutedPoliticianId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: politicianMutes.id })
    .from(politicianMutes)
    .where(
      and(
        eq(politicianMutes.muterPoliticianId, muterPoliticianId),
        eq(politicianMutes.mutedPoliticianId, mutedPoliticianId),
      ),
    )
    .limit(1);
  return Boolean(rows[0]);
}

function uniqueParticipants(creatorId: string, participantPoliticianIds: string[]): string[] {
  const set = new Set(participantPoliticianIds.filter(Boolean));
  set.add(creatorId);
  return [...set];
}

export async function createGroupThread(
  db: CommsDb,
  opts: {
    createdByPoliticianId: string;
    title: string;
    participantPoliticianIds: string[];
    kind?: Extract<ThreadKind, "group" | "party" | "coalition">;
    partyId?: string | null;
    coalitionAgreementId?: string | null;
  },
): Promise<{ threadId: string; participantCount: number }> {
  const title = opts.title.trim();
  if (!title || title.length > 120) {
    throw new CommunicationsError("Title required (max 120 chars)", "validation");
  }
  const kind = opts.kind ?? "group";
  const participants = uniqueParticipants(opts.createdByPoliticianId, opts.participantPoliticianIds);
  if (participants.length > MAX_PARTICIPANTS) {
    throw new CommunicationsError(`At most ${MAX_PARTICIPANTS} participants`, "capacity");
  }
  if (participants.length < 2) {
    throw new CommunicationsError("At least one other participant required", "validation");
  }

  for (const pid of participants) {
    if (pid === opts.createdByPoliticianId) continue;
    if (await isBlockedPair(db, opts.createdByPoliticianId, pid)) {
      throw new CommunicationsError("Cannot include a blocked politician", "blocked");
    }
  }

  const existing = await db
    .select({ id: politicians.id })
    .from(politicians)
    .where(inArray(politicians.id, participants));
  if (existing.length !== participants.length) {
    throw new CommunicationsError("Unknown politician in participants", "not_found");
  }

  const [thread] = await db
    .insert(messageThreads)
    .values({
      kind,
      title,
      partyId: opts.partyId ?? null,
      coalitionAgreementId: opts.coalitionAgreementId ?? null,
      createdByPoliticianId: opts.createdByPoliticianId,
      maxParticipants: MAX_PARTICIPANTS,
    })
    .returning({ id: messageThreads.id });

  await db.insert(messageThreadParticipants).values(
    participants.map((politicianId) => ({
      threadId: thread!.id,
      politicianId,
    })),
  );

  await notifyPoliticianOwners(
    db,
    participants,
    "thread_invite",
    { threadId: thread!.id, title, kind },
    opts.createdByPoliticianId,
  );

  return { threadId: thread!.id, participantCount: participants.length };
}

export async function createPressConference(
  db: CommsDb,
  opts: {
    createdByPoliticianId: string;
    title: string;
    openingStatement: string;
    invitePoliticianIds?: string[];
    channel?: CommunicationChannel;
  },
): Promise<{ threadId: string; openingMessageId: string }> {
  const title = opts.title.trim();
  const body = opts.openingStatement.trim();
  if (!title || title.length > 120) {
    throw new CommunicationsError("Title required (max 120 chars)", "validation");
  }
  if (!body || body.length > MAX_BODY) {
    throw new CommunicationsError(`Opening statement required (max ${MAX_BODY} chars)`, "validation");
  }

  const participants = uniqueParticipants(
    opts.createdByPoliticianId,
    opts.invitePoliticianIds ?? [],
  );
  if (participants.length > MAX_PARTICIPANTS) {
    throw new CommunicationsError(`At most ${MAX_PARTICIPANTS} participants`, "capacity");
  }

  for (const pid of participants) {
    if (pid === opts.createdByPoliticianId) continue;
    if (await isBlockedPair(db, opts.createdByPoliticianId, pid)) {
      throw new CommunicationsError("Cannot invite a blocked politician", "blocked");
    }
  }

  const [thread] = await db
    .insert(messageThreads)
    .values({
      kind: "press",
      title,
      createdByPoliticianId: opts.createdByPoliticianId,
      maxParticipants: MAX_PARTICIPANTS,
    })
    .returning({ id: messageThreads.id });

  await db.insert(messageThreadParticipants).values(
    participants.map((politicianId) => ({
      threadId: thread!.id,
      politicianId,
    })),
  );

  const [msg] = await db
    .insert(threadMessages)
    .values({
      threadId: thread!.id,
      senderPoliticianId: opts.createdByPoliticianId,
      body,
      channel: opts.channel ?? "ic",
    })
    .returning({ id: threadMessages.id });

  await notifyPoliticianOwners(
    db,
    participants,
    "press_conference",
    { threadId: thread!.id, title },
    opts.createdByPoliticianId,
  );

  return { threadId: thread!.id, openingMessageId: msg!.id };
}

export async function postToThread(
  db: CommsDb,
  opts: {
    threadId: string;
    senderPoliticianId: string;
    body: string;
    channel?: CommunicationChannel;
  },
): Promise<{ messageId: string; sentAt: Date }> {
  const body = opts.body.trim();
  if (!body || body.length > MAX_BODY) {
    throw new CommunicationsError(`Message body required (max ${MAX_BODY} chars)`, "validation");
  }

  const thread = await db
    .select()
    .from(messageThreads)
    .where(eq(messageThreads.id, opts.threadId))
    .limit(1);
  if (!thread[0]) throw new CommunicationsError("Thread not found", "not_found");
  if (thread[0].closedAt) throw new CommunicationsError("Thread is closed", "closed");

  const membership = await db
    .select()
    .from(messageThreadParticipants)
    .where(
      and(
        eq(messageThreadParticipants.threadId, opts.threadId),
        eq(messageThreadParticipants.politicianId, opts.senderPoliticianId),
        isNull(messageThreadParticipants.leftAt),
      ),
    )
    .limit(1);
  if (!membership[0]) throw new CommunicationsError("Not a participant", "forbidden");

  const active = await db
    .select({ politicianId: messageThreadParticipants.politicianId })
    .from(messageThreadParticipants)
    .where(
      and(
        eq(messageThreadParticipants.threadId, opts.threadId),
        isNull(messageThreadParticipants.leftAt),
        ne(messageThreadParticipants.politicianId, opts.senderPoliticianId),
      ),
    );

  for (const p of active) {
    if (await isBlockedPair(db, opts.senderPoliticianId, p.politicianId)) {
      throw new CommunicationsError("Blocked relative to a participant", "blocked");
    }
  }

  const [msg] = await db
    .insert(threadMessages)
    .values({
      threadId: opts.threadId,
      senderPoliticianId: opts.senderPoliticianId,
      body,
      channel: opts.channel ?? "ic",
    })
    .returning({ id: threadMessages.id, sentAt: threadMessages.sentAt });

  const notifyTargets: string[] = [];
  for (const p of active) {
    if (await isMutedBy(db, p.politicianId, opts.senderPoliticianId)) continue;
    notifyTargets.push(p.politicianId);
  }
  await notifyPoliticianOwners(db, notifyTargets, "thread_message", {
    threadId: opts.threadId,
    messageId: msg!.id,
    fromPoliticianId: opts.senderPoliticianId,
    channel: opts.channel ?? "ic",
  });

  return { messageId: msg!.id, sentAt: msg!.sentAt };
}

export async function listThreadsForPolitician(
  db: CommsDb,
  politicianId: string,
): Promise<
  Array<{
    id: string;
    kind: string;
    title: string;
    partyId: string | null;
    coalitionAgreementId: string | null;
    createdByPoliticianId: string;
    maxParticipants: number;
    createdAt: Date;
    closedAt: Date | null;
    joinedAt: Date;
    lastReadAt: Date | null;
  }>
> {
  const rows = await db
    .select({
      id: messageThreads.id,
      kind: messageThreads.kind,
      title: messageThreads.title,
      partyId: messageThreads.partyId,
      coalitionAgreementId: messageThreads.coalitionAgreementId,
      createdByPoliticianId: messageThreads.createdByPoliticianId,
      maxParticipants: messageThreads.maxParticipants,
      createdAt: messageThreads.createdAt,
      closedAt: messageThreads.closedAt,
      joinedAt: messageThreadParticipants.joinedAt,
      lastReadAt: messageThreadParticipants.lastReadAt,
    })
    .from(messageThreadParticipants)
    .innerJoin(messageThreads, eq(messageThreadParticipants.threadId, messageThreads.id))
    .where(
      and(
        eq(messageThreadParticipants.politicianId, politicianId),
        isNull(messageThreadParticipants.leftAt),
      ),
    )
    .orderBy(desc(messageThreads.createdAt));
  return rows;
}

export async function getThreadWithMessages(
  db: CommsDb,
  opts: { threadId: string; viewerPoliticianId: string },
) {
  const membership = await db
    .select()
    .from(messageThreadParticipants)
    .where(
      and(
        eq(messageThreadParticipants.threadId, opts.threadId),
        eq(messageThreadParticipants.politicianId, opts.viewerPoliticianId),
        isNull(messageThreadParticipants.leftAt),
      ),
    )
    .limit(1);
  if (!membership[0]) throw new CommunicationsError("Not a participant", "forbidden");

  const thread = await db
    .select()
    .from(messageThreads)
    .where(eq(messageThreads.id, opts.threadId))
    .limit(1);
  if (!thread[0]) throw new CommunicationsError("Thread not found", "not_found");

  const msgs = await db
    .select({
      id: threadMessages.id,
      senderPoliticianId: threadMessages.senderPoliticianId,
      body: threadMessages.body,
      channel: threadMessages.channel,
      sentAt: threadMessages.sentAt,
      removedAt: threadMessages.removedAt,
      senderName: politicians.fullName,
    })
    .from(threadMessages)
    .innerJoin(politicians, eq(threadMessages.senderPoliticianId, politicians.id))
    .where(eq(threadMessages.threadId, opts.threadId))
    .orderBy(threadMessages.sentAt);

  const muted = await db
    .select({ mutedPoliticianId: politicianMutes.mutedPoliticianId })
    .from(politicianMutes)
    .where(eq(politicianMutes.muterPoliticianId, opts.viewerPoliticianId));
  const mutedSet = new Set(muted.map((m) => m.mutedPoliticianId));

  const filtered = msgs
    .filter((m) => !mutedSet.has(m.senderPoliticianId) || m.senderPoliticianId === opts.viewerPoliticianId)
    .map((m) => ({
      ...m,
      body: m.removedAt ? "[removed]" : m.body,
    }));

  await db
    .update(messageThreadParticipants)
    .set({ lastReadAt: new Date() })
    .where(
      and(
        eq(messageThreadParticipants.threadId, opts.threadId),
        eq(messageThreadParticipants.politicianId, opts.viewerPoliticianId),
      ),
    );

  return { thread: thread[0], messages: filtered, participants: membership };
}

export async function leaveThread(
  db: CommsDb,
  opts: { threadId: string; politicianId: string },
): Promise<{ ok: true }> {
  const membership = await db
    .select()
    .from(messageThreadParticipants)
    .where(
      and(
        eq(messageThreadParticipants.threadId, opts.threadId),
        eq(messageThreadParticipants.politicianId, opts.politicianId),
        isNull(messageThreadParticipants.leftAt),
      ),
    )
    .limit(1);
  if (!membership[0]) throw new CommunicationsError("Not a participant", "forbidden");

  await db
    .update(messageThreadParticipants)
    .set({ leftAt: new Date() })
    .where(
      and(
        eq(messageThreadParticipants.threadId, opts.threadId),
        eq(messageThreadParticipants.politicianId, opts.politicianId),
      ),
    );

  return { ok: true };
}

export async function listNotifications(
  db: CommsDb,
  opts: { accountId: string; limit?: number; unreadOnly?: boolean },
) {
  const limit = Math.min(opts.limit ?? 30, 100);
  const rows = await db
    .select()
    .from(notifications)
    .where(
      opts.unreadOnly
        ? and(eq(notifications.accountId, opts.accountId), isNull(notifications.readAt))
        : eq(notifications.accountId, opts.accountId),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
  return rows;
}

export async function markNotificationsRead(
  db: CommsDb,
  opts: { accountId: string; notificationIds?: string[]; all?: boolean },
): Promise<{ updated: number }> {
  const now = new Date();
  if (opts.all) {
    const result = await db
      .update(notifications)
      .set({ readAt: now })
      .where(and(eq(notifications.accountId, opts.accountId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return { updated: result.length };
  }
  if (!opts.notificationIds?.length) return { updated: 0 };
  const result = await db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.accountId, opts.accountId),
        inArray(notifications.id, opts.notificationIds),
        isNull(notifications.readAt),
      ),
    )
    .returning({ id: notifications.id });
  return { updated: result.length };
}

export async function unreadNotificationCount(db: CommsDb, accountId: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.accountId, accountId), isNull(notifications.readAt)));
  return Number(row?.value ?? 0);
}
