/**
 * Phase 4 communications integrity.
 * Helper assertions always run. Live Postgres cases require DATABASE_URL.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  accounts,
  messageThreadParticipants,
  messageThreads,
  notifications,
  politicianBlocks,
  politicians,
  threadMessages,
} from "../schema";
import {
  CommunicationsError,
  createGroupThread,
  createPressConference,
  leaveThread,
  listThreadsForPolitician,
  notifyAccount,
  postToThread,
} from "./communications-authoritative";

describe("communications helpers (no DB)", () => {
  it("exposes a typed CommunicationsError", () => {
    const err = new CommunicationsError("blocked", "blocked");
    expect(err.code).toBe("blocked");
    expect(err.name).toBe("CommunicationsError");
  });
});

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("Phase 4 communications integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS message_threads (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        kind text NOT NULL,
        title text NOT NULL,
        party_id uuid,
        coalition_agreement_id uuid,
        created_by_politician_id uuid NOT NULL REFERENCES politicians(id) ON DELETE cascade,
        max_participants integer DEFAULT 20 NOT NULL,
        created_at timestamptz DEFAULT now() NOT NULL,
        closed_at timestamptz
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS message_thread_participants (
        thread_id uuid NOT NULL REFERENCES message_threads(id) ON DELETE cascade,
        politician_id uuid NOT NULL REFERENCES politicians(id) ON DELETE cascade,
        joined_at timestamptz DEFAULT now() NOT NULL,
        left_at timestamptz,
        last_read_at timestamptz,
        PRIMARY KEY (thread_id, politician_id)
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS thread_messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        thread_id uuid NOT NULL REFERENCES message_threads(id) ON DELETE cascade,
        sender_politician_id uuid NOT NULL REFERENCES politicians(id) ON DELETE cascade,
        body text NOT NULL,
        channel text DEFAULT 'ic' NOT NULL,
        sent_at timestamptz DEFAULT now() NOT NULL,
        removed_at timestamptz
      )
    `);
  });

  async function insertHuman(label: string) {
    const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const [pol] = await db
      .insert(politicians)
      .values({
        fullName: `Comms ${suffix}`,
        slug: `comms-${suffix}`,
        isNpc: false,
        activityStatus: "active",
      })
      .returning({ id: politicians.id });
    return pol!.id;
  }

  it("creates a group thread (≤20), posts, lists, and leaves", async () => {
    const a = await insertHuman("a");
    const b = await insertHuman("b");

    const created = await createGroupThread(db, {
      createdByPoliticianId: a,
      title: `Group ${Date.now()}`,
      participantPoliticianIds: [b],
    });
    expect(created.participantCount).toBe(2);

    const posted = await postToThread(db, {
      threadId: created.threadId,
      senderPoliticianId: a,
      body: "Hello chamber",
      channel: "ic",
    });
    expect(posted.messageId).toBeTruthy();

    const listed = await listThreadsForPolitician(db, a);
    expect(listed.some((t) => t.id === created.threadId)).toBe(true);

    await leaveThread(db, { threadId: created.threadId, politicianId: b });
    const part = await db
      .select()
      .from(messageThreadParticipants)
      .where(
        and(
          eq(messageThreadParticipants.threadId, created.threadId),
          eq(messageThreadParticipants.politicianId, b),
        ),
      );
    expect(part[0]?.leftAt).toBeTruthy();
  });

  it("rejects threads that include a blocked politician", async () => {
    const a = await insertHuman("block-a");
    const b = await insertHuman("block-b");
    await db.insert(politicianBlocks).values({
      blockerPoliticianId: a,
      blockedPoliticianId: b,
    });

    await expect(
      createGroupThread(db, {
        createdByPoliticianId: a,
        title: "Blocked group",
        participantPoliticianIds: [b],
      }),
    ).rejects.toMatchObject({ code: "blocked" });
  });

  it("creates a press conference with opening Q&A message", async () => {
    const host = await insertHuman("press-host");
    const guest = await insertHuman("press-guest");
    const press = await createPressConference(db, {
      createdByPoliticianId: host,
      title: `Press ${Date.now()}`,
      openingStatement: "Opening remarks for the press pool.",
      invitePoliticianIds: [guest],
    });

    const thread = await db
      .select()
      .from(messageThreads)
      .where(eq(messageThreads.id, press.threadId))
      .limit(1);
    expect(thread[0]?.kind).toBe("press");

    const msgs = await db
      .select()
      .from(threadMessages)
      .where(eq(threadMessages.threadId, press.threadId));
    expect(msgs).toHaveLength(1);
    expect(msgs[0]?.id).toBe(press.openingMessageId);

    await postToThread(db, {
      threadId: press.threadId,
      senderPoliticianId: guest,
      body: "Question: what is the government's priority?",
      channel: "ic",
    });
    const after = await db
      .select()
      .from(threadMessages)
      .where(eq(threadMessages.threadId, press.threadId));
    expect(after.length).toBe(2);
  });

  it("inserts notifications via notifyAccount", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const [acct] = await db
      .insert(accounts)
      .values({
        username: `comms_notify_${suffix}`,
        email: `comms_notify_${suffix}@example.com`,
        passwordHash: "!",
      })
      .returning({ id: accounts.id });

    const n = await notifyAccount(db, {
      accountId: acct!.id,
      type: "test_ping",
      payload: { ok: true },
    });
    const rows = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.id, n.id), isNull(notifications.readAt)));
    expect(rows).toHaveLength(1);
  });
});
