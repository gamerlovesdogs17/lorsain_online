/**
 * Phase 4 moderation — reports, sanctions, appeals, account deletion.
 * Humans are NEVER converted to NPCs. Deletion/suspension uses population retire hooks.
 */
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../index";
import {
  accountOwnership,
  accountSanctions,
  accounts,
  auditLog,
  contentReports,
  messages,
  moderationActions,
  moderationAppeals,
  politicalStatements,
  portraitVariants,
  registrationFingerprints,
  sessions,
  statementReplies,
  threadMessages,
} from "../schema";
import { onHumanCharacterRetired } from "./population-authoritative";

export class ModerationError extends Error {
  constructor(
    message: string,
    public readonly code: "not_found" | "forbidden" | "validation" | "conflict" = "validation",
  ) {
    super(message);
    this.name = "ModerationError";
  }
}

async function writeAudit(
  db: Database,
  opts: {
    eventType: string;
    actorAccountId: string | null;
    targetEntity?: string;
    targetId?: string | null;
    payload?: Record<string, unknown>;
  },
) {
  await db.insert(auditLog).values({
    eventType: opts.eventType,
    actorAccountId: opts.actorAccountId,
    targetEntity: opts.targetEntity ?? null,
    targetId: opts.targetId ?? null,
    payload: opts.payload ?? {},
  });
}

async function recordAction(
  db: Database,
  opts: {
    actorAccountId: string | null;
    actionType: string;
    targetType: string;
    targetId?: string | null;
    payload?: Record<string, unknown>;
  },
) {
  await db.insert(moderationActions).values({
    actorAccountId: opts.actorAccountId,
    actionType: opts.actionType,
    targetType: opts.targetType,
    targetId: opts.targetId ?? null,
    payload: opts.payload ?? {},
  });
  await writeAudit(db, {
    eventType: `moderation.${opts.actionType}`,
    actorAccountId: opts.actorAccountId,
    targetEntity: opts.targetType,
    targetId: opts.targetId,
    payload: opts.payload,
  });
}

export async function fileReport(
  db: Database,
  opts: {
    reporterAccountId: string;
    targetType: string;
    category: string;
    details?: string;
    targetPoliticianId?: string;
    targetPortraitVariantId?: string;
    targetContentId?: string;
  },
) {
  const allowed = [
    "portrait",
    "message",
    "thread_message",
    "statement",
    "statement_reply",
    "bio",
  ];
  if (!allowed.includes(opts.targetType)) {
    throw new ModerationError(`Invalid targetType: ${opts.targetType}`);
  }
  const [row] = await db
    .insert(contentReports)
    .values({
      reporterAccountId: opts.reporterAccountId,
      targetType: opts.targetType,
      category: opts.category,
      details: opts.details ?? null,
      targetPoliticianId: opts.targetPoliticianId ?? null,
      targetPortraitVariantId: opts.targetPortraitVariantId ?? null,
      targetContentId: opts.targetContentId ?? null,
      status: "open",
    })
    .returning();
  await writeAudit(db, {
    eventType: "moderation.report_filed",
    actorAccountId: opts.reporterAccountId,
    targetEntity: opts.targetType,
    targetId: opts.targetContentId ?? opts.targetPortraitVariantId ?? opts.targetPoliticianId,
    payload: { reportId: row!.id, category: opts.category },
  });
  return row!;
}

async function removeReportedContent(
  db: Database,
  targetType: string,
  targetContentId: string | null,
  targetPortraitVariantId: string | null,
) {
  const now = new Date();
  if (targetType === "message" && targetContentId) {
    await db
      .update(messages)
      .set({ removedAt: now, body: "[removed]" })
      .where(eq(messages.id, targetContentId));
  } else if (targetType === "thread_message" && targetContentId) {
    await db
      .update(threadMessages)
      .set({ removedAt: now, body: "[removed]" })
      .where(eq(threadMessages.id, targetContentId));
  } else if (targetType === "statement" && targetContentId) {
    await db
      .update(politicalStatements)
      .set({ removedAt: now, moderationStatus: "removed" })
      .where(eq(politicalStatements.id, targetContentId));
  } else if (targetType === "statement_reply" && targetContentId) {
    await db
      .update(statementReplies)
      .set({ removedAt: now, body: "[removed]" })
      .where(eq(statementReplies.id, targetContentId));
  } else if (targetType === "portrait" && targetPortraitVariantId) {
    await db
      .update(portraitVariants)
      .set({ isActive: false, moderationStatus: "rejected" })
      .where(eq(portraitVariants.id, targetPortraitVariantId));
  }
}

export async function resolveReport(
  db: Database,
  opts: {
    reportId: string;
    resolverAccountId: string;
    resolution: "dismissed" | "actioned" | "escalated";
    note?: string;
  },
) {
  const [report] = await db
    .select()
    .from(contentReports)
    .where(eq(contentReports.id, opts.reportId))
    .limit(1);
  if (!report) throw new ModerationError("Report not found", "not_found");
  if (report.status !== "open" && report.status !== "escalated") {
    throw new ModerationError("Report already resolved", "conflict");
  }

  if (opts.resolution === "actioned") {
    await removeReportedContent(
      db,
      report.targetType,
      report.targetContentId,
      report.targetPortraitVariantId,
    );
  }

  await db
    .update(contentReports)
    .set({
      status: opts.resolution,
      resolvedAt: new Date(),
      resolverAccountId: opts.resolverAccountId,
      resolutionNote: opts.note ?? null,
    })
    .where(eq(contentReports.id, opts.reportId));

  await recordAction(db, {
    actorAccountId: opts.resolverAccountId,
    actionType: `report_${opts.resolution}`,
    targetType: "content_report",
    targetId: opts.reportId,
    payload: { note: opts.note ?? null },
  });

  return { ok: true as const };
}

export async function suspendAccount(
  db: Database,
  opts: {
    accountId: string;
    issuedByAccountId: string;
    reason: string;
    until: Date;
    relatedReportId?: string;
  },
) {
  await db
    .update(accounts)
    .set({ suspendedUntil: opts.until, updatedAt: new Date() })
    .where(eq(accounts.id, opts.accountId));

  const [sanction] = await db
    .insert(accountSanctions)
    .values({
      accountId: opts.accountId,
      kind: "suspension",
      reason: opts.reason,
      endsAt: opts.until,
      issuedByAccountId: opts.issuedByAccountId,
      relatedReportId: opts.relatedReportId ?? null,
    })
    .returning();

  await recordAction(db, {
    actorAccountId: opts.issuedByAccountId,
    actionType: "suspend_account",
    targetType: "account",
    targetId: opts.accountId,
    payload: { until: opts.until.toISOString(), reason: opts.reason },
  });

  return sanction!;
}

export async function banAccount(
  db: Database,
  opts: {
    accountId: string;
    issuedByAccountId: string;
    reason: string;
    relatedReportId?: string;
    /** When true, retire owned human characters (never NPC-convert). */
    retireCharacters?: boolean;
  },
) {
  await db
    .update(accounts)
    .set({ isBanned: true, banReason: opts.reason, updatedAt: new Date() })
    .where(eq(accounts.id, opts.accountId));

  await db.delete(sessions).where(eq(sessions.accountId, opts.accountId));

  const [sanction] = await db
    .insert(accountSanctions)
    .values({
      accountId: opts.accountId,
      kind: "ban",
      reason: opts.reason,
      issuedByAccountId: opts.issuedByAccountId,
      relatedReportId: opts.relatedReportId ?? null,
    })
    .returning();

  if (opts.retireCharacters !== false) {
    const owned = await db
      .select({ politicianId: accountOwnership.politicianId })
      .from(accountOwnership)
      .where(
        and(eq(accountOwnership.accountId, opts.accountId), isNull(accountOwnership.releasedAt)),
      );
    for (const o of owned) {
      await onHumanCharacterRetired(db, {
        politicianId: o.politicianId,
        reason: "moderation_ban",
      });
    }
  }

  await recordAction(db, {
    actorAccountId: opts.issuedByAccountId,
    actionType: "ban_account",
    targetType: "account",
    targetId: opts.accountId,
    payload: { reason: opts.reason },
  });

  return sanction!;
}

export async function submitAppeal(
  db: Database,
  opts: { accountId: string; reason: string; reportId?: string },
) {
  if (!opts.reason.trim()) throw new ModerationError("Appeal reason required");
  const [row] = await db
    .insert(moderationAppeals)
    .values({
      accountId: opts.accountId,
      reason: opts.reason.trim(),
      reportId: opts.reportId ?? null,
      status: "open",
    })
    .returning();
  await writeAudit(db, {
    eventType: "moderation.appeal_submitted",
    actorAccountId: opts.accountId,
    targetEntity: "moderation_appeal",
    targetId: row!.id,
  });
  return row!;
}

export async function resolveAppeal(
  db: Database,
  opts: {
    appealId: string;
    resolverAccountId: string;
    resolution: "accepted" | "rejected";
    note?: string;
  },
) {
  const [appeal] = await db
    .select()
    .from(moderationAppeals)
    .where(eq(moderationAppeals.id, opts.appealId))
    .limit(1);
  if (!appeal) throw new ModerationError("Appeal not found", "not_found");
  if (appeal.status !== "open") throw new ModerationError("Appeal already resolved", "conflict");

  if (opts.resolution === "accepted") {
    await db
      .update(accounts)
      .set({
        isBanned: false,
        banReason: null,
        suspendedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(accounts.id, appeal.accountId));
  }

  await db
    .update(moderationAppeals)
    .set({
      status: opts.resolution,
      resolvedAt: new Date(),
      resolverAccountId: opts.resolverAccountId,
      resolutionNote: opts.note ?? null,
    })
    .where(eq(moderationAppeals.id, opts.appealId));

  await recordAction(db, {
    actorAccountId: opts.resolverAccountId,
    actionType: `appeal_${opts.resolution}`,
    targetType: "moderation_appeal",
    targetId: opts.appealId,
    payload: { note: opts.note ?? null },
  });

  return { ok: true as const };
}

export function hashFingerprint(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function recordRegistrationFingerprint(
  db: Database,
  opts: { accountId: string; ip: string; device: string },
) {
  const ipHash = hashFingerprint(opts.ip || "unknown");
  const deviceHash = hashFingerprint(opts.device || "unknown");
  const [row] = await db
    .insert(registrationFingerprints)
    .values({ accountId: opts.accountId, ipHash, deviceHash })
    .returning();
  return row!;
}

export async function detectDuplicateRegistrations(
  db: Database,
  opts: { ipHash: string; deviceHash: string; excludeAccountId?: string },
) {
  const rows = await db
    .select({
      accountId: registrationFingerprints.accountId,
      ipHash: registrationFingerprints.ipHash,
      deviceHash: registrationFingerprints.deviceHash,
      createdAt: registrationFingerprints.createdAt,
    })
    .from(registrationFingerprints)
    .where(
      and(
        or(
          eq(registrationFingerprints.ipHash, opts.ipHash),
          eq(registrationFingerprints.deviceHash, opts.deviceHash),
        ),
        opts.excludeAccountId
          ? sql`${registrationFingerprints.accountId} <> ${opts.excludeAccountId}`
          : sql`true`,
      ),
    )
    .limit(50);

  return {
    candidates: rows,
    softFlag: rows.length > 0,
  };
}

/** Soft request marker — writes audit before hard erasure. */
export async function requestAccountDeletion(
  db: Database,
  opts: { accountId: string },
): Promise<{ requested: true }> {
  const [account] = await db
    .select({ id: accounts.id, deletedAt: accounts.deletedAt })
    .from(accounts)
    .where(eq(accounts.id, opts.accountId))
    .limit(1);
  if (!account) throw new ModerationError("Account not found", "not_found");
  if (account.deletedAt) throw new ModerationError("Already deleted", "conflict");
  await writeAudit(db, {
    eventType: "moderation.deletion_requested",
    actorAccountId: opts.accountId,
    targetEntity: "account",
    targetId: opts.accountId,
  });
  return { requested: true };
}

/**
 * GDPR-style account deletion.
 * Retires human characters via population hooks — never sets isNpc=true.
 */
export async function executeAccountDeletion(
  db: Database,
  opts: { accountId: string; confirmUsername: string },
) {
  const [account] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, opts.accountId))
    .limit(1);
  if (!account) throw new ModerationError("Account not found", "not_found");
  if (account.deletedAt) throw new ModerationError("Already deleted", "conflict");
  if (account.username !== opts.confirmUsername) {
    throw new ModerationError("Username confirmation mismatch", "validation");
  }

  const owned = await db
    .select({ politicianId: accountOwnership.politicianId })
    .from(accountOwnership)
    .where(and(eq(accountOwnership.accountId, opts.accountId), isNull(accountOwnership.releasedAt)));

  for (const o of owned) {
    await onHumanCharacterRetired(db, {
      politicianId: o.politicianId,
      reason: "account_deletion",
    });
    await db
      .update(accountOwnership)
      .set({ releasedAt: new Date() })
      .where(
        and(
          eq(accountOwnership.accountId, opts.accountId),
          eq(accountOwnership.politicianId, o.politicianId),
          isNull(accountOwnership.releasedAt),
        ),
      );
  }

  const polIds = owned.map((o) => o.politicianId);
  if (polIds.length) {
    await db
      .update(messages)
      .set({ body: "[deleted]" })
      .where(or(inArray(messages.senderId, polIds), inArray(messages.recipientId, polIds)));
    await db
      .update(threadMessages)
      .set({ body: "[deleted]" })
      .where(inArray(threadMessages.senderPoliticianId, polIds));
    await db
      .update(portraitVariants)
      .set({ isActive: false, moderationStatus: "deleted" })
      .where(inArray(portraitVariants.politicianId, polIds));
  }

  await db.delete(sessions).where(eq(sessions.accountId, opts.accountId));

  const hash = createHash("sha256").update(account.id).digest("hex").slice(0, 12);
  await db
    .update(accounts)
    .set({
      email: `deleted+${hash}@example.com`,
      passwordHash: "deleted",
      deletedAt: new Date(),
      anonymizedAt: new Date(),
      updatedAt: new Date(),
      isBanned: true,
      banReason: "account_deleted",
    })
    .where(eq(accounts.id, opts.accountId));

  await recordAction(db, {
    actorAccountId: opts.accountId,
    actionType: "account_deletion",
    targetType: "account",
    targetId: opts.accountId,
    payload: { retiredPoliticians: polIds },
  });

  return { ok: true as const, retiredPoliticians: polIds };
}
