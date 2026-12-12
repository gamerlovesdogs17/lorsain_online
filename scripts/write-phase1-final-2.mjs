import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const w = (rel, body) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  console.log("W", rel);
};

// Patch register route to use email verification
w("apps/web/src/app/api/auth/register/route.ts", `import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { RegisterSchema } from "@lorsain/types";
import { accounts } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/auth-session";
import { isDevAutoVerifyEnabled, issueEmailVerification } from "@/lib/email/verification";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { username, email, password } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  // Hard guard: never auto-verify in production
  if (process.env.NODE_ENV === "production" && process.env.AUTH_DEV_AUTO_VERIFY === "true") {
    console.error("AUTH_DEV_AUTO_VERIFY must not be enabled in production");
    return NextResponse.json({ error: "Misconfigured server" }, { status: 500 });
  }

  try {
    const db = getDb();

    const existing = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.email, normalizedEmail))
      .limit(1);
    if (existing[0]) {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }

    const byUser = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.username, username))
      .limit(1);
    if (byUser[0]) {
      return NextResponse.json({ error: "Username taken" }, { status: 409 });
    }

    const autoVerify = isDevAutoVerifyEnabled();
    const passwordHash = await hashPassword(password);
    const inserted = await db
      .insert(accounts)
      .values({
        username,
        email: normalizedEmail,
        passwordHash,
        emailVerified: autoVerify,
      })
      .returning({
        id: accounts.id,
        username: accounts.username,
        email: accounts.email,
        emailVerified: accounts.emailVerified,
      });

    const account = inserted[0];
    if (!account) {
      return NextResponse.json({ error: "Could not create account" }, { status: 500 });
    }

    if (!autoVerify) {
      try {
        await issueEmailVerification(account.id, account.email, account.username);
      } catch (err) {
        console.error("verification email failed", err);
        // Account exists; client can request resend
      }
    }

    await createSession(account.id, {
      userAgent: request.headers.get("user-agent") ?? undefined,
    });

    return NextResponse.json(
      {
        account: {
          id: account.id,
          username: account.username,
          email: account.email,
          emailVerified: account.emailVerified,
        },
        verificationRequired: !account.emailVerified,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("register failed", err);
    return NextResponse.json({ error: "Registration unavailable" }, { status: 503 });
  }
}
`);

w("apps/web/src/app/api/auth/verify-email/route.ts", `import { NextResponse } from "next/server";
import { consumeVerificationToken } from "@/lib/email/verification";

export async function POST(request: Request) {
  let body: { token?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const token = body.token ?? "";
  if (!token) return NextResponse.json({ error: "Token required" }, { status: 400 });

  try {
    const result = await consumeVerificationToken(token);
    if (!result.ok) {
      return NextResponse.json({ error: "Invalid or expired token" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("verify-email failed", err);
    return NextResponse.json({ error: "Verification unavailable" }, { status: 503 });
  }
}
`);

w("apps/web/src/app/api/auth/resend-verification/route.ts", `import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { issueEmailVerification } from "@/lib/email/verification";

export async function POST() {
  try {
    const account = await getCurrentAccount();
    if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (account.emailVerified) {
      return NextResponse.json({ ok: true, alreadyVerified: true });
    }
    await issueEmailVerification(account.id, account.email, account.username);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Resend failed";
    const status = /rate limit|wait/i.test(msg) ? 429 : 503;
    return NextResponse.json({ error: msg }, { status });
  }
}
`);

w("apps/web/src/app/verify-email/page.tsx", `"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { GameShell } from "@/components/shell/GameShell";

function VerifyInner() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") ?? "";
  const [status, setStatus] = useState<"pending" | "ok" | "error">("pending");
  const [message, setMessage] = useState("Verifying…");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token.");
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (cancelled) return;
      if (!res.ok) {
        setStatus("error");
        setMessage("Invalid or expired verification link.");
        return;
      }
      setStatus("ok");
      setMessage("Email verified. Redirecting…");
      setTimeout(() => router.push("/agenda"), 1200);
    })();
    return () => {
      cancelled = true;
    };
  }, [token, router]);

  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Email verification</h1>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <p role="status" style={{ margin: 0, color: status === "error" ? "var(--color-danger)" : "var(--color-text-muted)" }}>
          {message}
        </p>
      </div>
    </GameShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<GameShell><p>Loading…</p></GameShell>}>
      <VerifyInner />
    </Suspense>
  );
}
`);

// Moderation APIs
w("apps/web/src/app/api/moderation/report-portrait/route.ts", `import { NextResponse } from "next/server";
import { and, eq, gt } from "@lorsain/db/drizzle";
import {
  contentReports,
  CONTENT_REPORT_CATEGORIES,
  portraitVariants,
  politicians,
  auditLog,
} from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

const rate = new Map<string, number[]>();

function allowReport(accountId: string) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const stamps = (rate.get(accountId) ?? []).filter((t) => now - t < windowMs);
  if (stamps.length >= 10) {
    rate.set(accountId, stamps);
    return false;
  }
  stamps.push(now);
  rate.set(accountId, stamps);
  return true;
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!allowReport(account.id)) {
    return NextResponse.json({ error: "Report rate limit exceeded" }, { status: 429 });
  }

  let body: { politicianId?: string; category?: string; details?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const politicianId = body.politicianId ?? "";
  const category = body.category ?? "";
  if (!politicianId || !(CONTENT_REPORT_CATEGORIES as readonly string[]).includes(category)) {
    return NextResponse.json({ error: "Invalid report" }, { status: 400 });
  }

  const db = getDb();
  const pol = await db.select().from(politicians).where(eq(politicians.id, politicianId)).limit(1);
  if (!pol[0] || pol[0].isNpc || !pol[0].portraitKey) {
    return NextResponse.json({ error: "No reportable portrait" }, { status: 400 });
  }

  const variant = await db
    .select()
    .from(portraitVariants)
    .where(
      and(
        eq(portraitVariants.politicianId, politicianId),
        eq(portraitVariants.isActive, true),
        eq(portraitVariants.variant, "200w"),
      ),
    )
    .limit(1);

  await db.insert(contentReports).values({
    reporterAccountId: account.id,
    targetType: "portrait",
    targetPoliticianId: politicianId,
    targetPortraitVariantId: variant[0]?.id ?? null,
    category,
    details: body.details?.slice(0, 500) ?? null,
  });

  await db.insert(auditLog).values({
    eventType: "portrait_reported",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: politicianId,
    payload: { category },
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
`);

w("apps/web/src/app/api/moderation/queue/route.ts", `import { NextResponse } from "next/server";
import { eq, desc } from "@lorsain/db/drizzle";
import { contentReports, politicians, accounts } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (account.role !== "moderator" && account.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = getDb();
  const rows = await db
    .select({
      id: contentReports.id,
      category: contentReports.category,
      details: contentReports.details,
      status: contentReports.status,
      createdAt: contentReports.createdAt,
      politicianId: politicians.id,
      politicianName: politicians.fullName,
      politicianSlug: politicians.slug,
      portraitKey: politicians.portraitKey,
      reporterUsername: accounts.username,
    })
    .from(contentReports)
    .leftJoin(politicians, eq(contentReports.targetPoliticianId, politicians.id))
    .leftJoin(accounts, eq(contentReports.reporterAccountId, accounts.id))
    .where(eq(contentReports.status, "open"))
    .orderBy(desc(contentReports.createdAt))
    .limit(100);

  return NextResponse.json({ reports: rows });
}
`);

w("apps/web/src/app/api/moderation/resolve/route.ts", `import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import {
  contentReports,
  portraitVariants,
  politicians,
  auditLog,
} from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { getObjectStorage } from "@/lib/storage";

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (account.role !== "moderator" && account.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { reportId?: string; action?: "dismiss" | "remove_portrait"; note?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const reportId = body.reportId ?? "";
  const action = body.action;
  if (!reportId || (action !== "dismiss" && action !== "remove_portrait")) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const db = getDb();
  const reports = await db.select().from(contentReports).where(eq(contentReports.id, reportId)).limit(1);
  const report = reports[0];
  if (!report || report.status !== "open") {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  if (action === "remove_portrait" && report.targetPoliticianId) {
    const variants = await db
      .select()
      .from(portraitVariants)
      .where(
        and(
          eq(portraitVariants.politicianId, report.targetPoliticianId),
          eq(portraitVariants.isActive, true),
        ),
      );

    // Deactivate + mark rejected so asset route can deny
    for (const v of variants) {
      await db
        .update(portraitVariants)
        .set({
          isActive: false,
          moderationStatus: "rejected",
          moderationNote: body.note ?? "Removed by moderator",
        })
        .where(eq(portraitVariants.id, v.id));
    }

    await db
      .update(politicians)
      .set({ portraitKey: null, updatedAt: new Date() })
      .where(eq(politicians.id, report.targetPoliticianId));

    // Best-effort delete from storage (prevent continued delivery via FS)
    const storage = getObjectStorage();
    await storage.deleteMany(variants.map((v) => v.storageKey)).catch(() => undefined);
  }

  await db
    .update(contentReports)
    .set({
      status: action === "dismiss" ? "dismissed" : "actioned",
      resolvedAt: new Date(),
      resolverAccountId: account.id,
      resolutionNote: body.note ?? null,
    })
    .where(eq(contentReports.id, reportId));

  await db.insert(auditLog).values({
    eventType: action === "dismiss" ? "report_dismissed" : "portrait_removed_by_moderation",
    actorAccountId: account.id,
    targetEntity: "content_report",
    targetId: reportId,
    payload: {
      politicianId: report.targetPoliticianId,
      note: body.note ?? null,
    },
  });

  return NextResponse.json({ ok: true });
}
`);

console.log("auth+moderation APIs written");
