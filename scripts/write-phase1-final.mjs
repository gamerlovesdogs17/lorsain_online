import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const w = (rel, body) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  console.log("W", rel);
};

// --- Moderation schema extension ---
w("packages/db/src/schema/moderation.ts", `import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { politicians } from "./politicians";
import { portraitVariants } from "./gameplay";

export const CONTENT_REPORT_CATEGORIES = [
  "inappropriate",
  "impersonation",
  "hate",
  "spam",
  "other",
] as const;

export const contentReports = pgTable(
  "content_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterAccountId: uuid("reporter_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(), // portrait | message | bio
    targetPoliticianId: uuid("target_politician_id").references(() => politicians.id, {
      onDelete: "cascade",
    }),
    targetPortraitVariantId: uuid("target_portrait_variant_id").references(
      () => portraitVariants.id,
      { onDelete: "set null" },
    ),
    category: text("category").notNull(),
    details: text("details"),
    status: text("status").notNull().default("open"), // open | dismissed | actioned
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolverAccountId: uuid("resolver_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    resolutionNote: text("resolution_note"),
  },
  (t) => [
    index("reports_status_idx").on(t.status),
    index("reports_reporter_idx").on(t.reporterAccountId),
  ],
);

export const emailVerificationTokens = pgTable(
  "email_verification_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("email_verify_account_idx").on(t.accountId)],
);
`);

// Update schema barrel
w("packages/db/src/schema/index.ts", `export * from "./accounts";
export * from "./politicians";
export * from "./parties";
export * from "./geography";
export * from "./gameplay";
export * from "./moderation";
`);

// --- Email provider ---
w("apps/web/src/lib/email/types.ts", `export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export interface EmailTransport {
  send(message: EmailMessage): Promise<{ id: string }>;
}
`);

w("apps/web/src/lib/email/console-transport.ts", `import type { EmailMessage, EmailTransport } from "./types";

/** Development transport — logs messages; never used when NODE_ENV=production unless forced. */
export class ConsoleEmailTransport implements EmailTransport {
  async send(message: EmailMessage) {
    const id = \`dev-\${Date.now()}\`;
    console.info("[email:dev]", { id, to: message.to, subject: message.subject });
    console.info("[email:dev] body:\\n" + message.text);
    return { id };
  }
}
`);

w("apps/web/src/lib/email/resend-transport.ts", `import type { EmailMessage, EmailTransport } from "./types";

/** Provisional Resend transport — requires RESEND_API_KEY. */
export class ResendEmailTransport implements EmailTransport {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}

  async send(message: EmailMessage) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: \`Bearer \${this.apiKey}\`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(\`Resend failed: \${res.status} \${body}\`);
    }
    const data = (await res.json()) as { id?: string };
    return { id: data.id ?? "resend-unknown" };
  }
}
`);

w("apps/web/src/lib/email/index.ts", `import { ConsoleEmailTransport } from "./console-transport";
import { ResendEmailTransport } from "./resend-transport";
import type { EmailTransport } from "./types";

export type { EmailMessage, EmailTransport } from "./types";

/**
 * Provider abstraction.
 * - production: requires EMAIL_TRANSPORT=resend + RESEND_API_KEY (or fails closed)
 * - development: console transport by default
 * AUTH_DEV_AUTO_VERIFY must never be true in production (enforced in auth register).
 */
export function getEmailTransport(): EmailTransport {
  const isProd = process.env.NODE_ENV === "production";
  const transport = process.env.EMAIL_TRANSPORT ?? (isProd ? "resend" : "console");

  if (transport === "console") {
    if (isProd && process.env.ALLOW_CONSOLE_EMAIL !== "true") {
      throw new Error("Console email transport is not allowed in production");
    }
    return new ConsoleEmailTransport();
  }

  if (transport === "resend") {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM ?? "Lorsain Online <noreply@lorsain.example>";
    if (!key) throw new Error("RESEND_API_KEY is required for resend transport");
    return new ResendEmailTransport(key, from);
  }

  throw new Error(\`Unknown EMAIL_TRANSPORT: \${transport}\`);
}
`);

w("apps/web/src/lib/email/verification.ts", `import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "@lorsain/db/drizzle";
import { emailVerificationTokens, accounts } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { getEmailTransport } from "./index";

const TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 10 * 60 * 1000;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function isDevAutoVerifyEnabled() {
  if (process.env.NODE_ENV === "production") return false;
  return process.env.AUTH_DEV_AUTO_VERIFY === "true";
}

export async function issueEmailVerification(accountId: string, email: string, username: string) {
  const db = getDb();
  const recent = await db
    .select({ createdAt: emailVerificationTokens.createdAt })
    .from(emailVerificationTokens)
    .where(eq(emailVerificationTokens.accountId, accountId))
    .orderBy(emailVerificationTokens.createdAt)
    .limit(1);

  // Rate: max 3 / hour — count recent
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentRows = await db
    .select({ id: emailVerificationTokens.id, createdAt: emailVerificationTokens.createdAt })
    .from(emailVerificationTokens)
    .where(eq(emailVerificationTokens.accountId, accountId));
  const lastHour = recentRows.filter((r) => r.createdAt > hourAgo);
  if (lastHour.length >= 3) {
    throw new Error("Verification email rate limit exceeded");
  }
  const newest = recentRows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (newest && Date.now() - newest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    throw new Error("Please wait before requesting another verification email");
  }

  const token = randomBytes(32).toString("base64url");
  await db.insert(emailVerificationTokens).values({
    accountId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + TTL_MS),
  });

  const base = process.env.APP_BASE_URL ?? "http://127.0.0.1:3011";
  const link = \`\${base}/verify-email?token=\${token}\`;
  await getEmailTransport().send({
    to: email,
    subject: "Verify your Lorsain Online account",
    text: \`Hello \${username},\\n\\nVerify your email: \${link}\\n\\nThis link expires in 24 hours.\\n\`,
    html: \`<p>Hello \${username},</p><p><a href="\${link}">Verify your email</a></p><p>This link expires in 24 hours.</p>\`,
  });

  return { sent: true };
}

export async function consumeVerificationToken(token: string) {
  const db = getDb();
  const tokenHash = hashToken(token);
  const rows = await db
    .select()
    .from(emailVerificationTokens)
    .where(
      and(
        eq(emailVerificationTokens.tokenHash, tokenHash),
        isNull(emailVerificationTokens.usedAt),
        gt(emailVerificationTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return { ok: false as const, reason: "invalid_or_expired" };

  await db
    .update(emailVerificationTokens)
    .set({ usedAt: new Date() })
    .where(eq(emailVerificationTokens.id, row.id));
  await db
    .update(accounts)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(eq(accounts.id, row.accountId));

  return { ok: true as const, accountId: row.accountId };
}
`);

console.log("partial write 1 done");
