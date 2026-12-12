import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AdminDeniedError,
  bootstrapOwnerAccount,
  isOwnerBootstrapOpen,
} from "@lorsain/db/services/admin";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/auth-session";

const Body = z.object({
  bootstrapSecret: z.string().min(32).max(200),
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_]+$/),
  email: z.string().email().max(200),
  password: z.string().min(10).max(200),
});

const attempts = new Map<string, number[]>();

function allowAttempt(ip: string) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const stamps = (attempts.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (stamps.length >= 5) {
    attempts.set(ip, stamps);
    return false;
  }
  stamps.push(now);
  attempts.set(ip, stamps);
  return true;
}

export async function GET() {
  const status = await isOwnerBootstrapOpen(getDb());
  return NextResponse.json({
    open: status.open,
    reason: status.reason ?? null,
  });
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  if (!allowAttempt(ip)) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = Body.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", issues: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const passwordHash = await hashPassword(parsed.data.password);
    const result = await bootstrapOwnerAccount(getDb(), {
      bootstrapSecret: parsed.data.bootstrapSecret,
      username: parsed.data.username,
      email: parsed.data.email,
      passwordHash,
    });

    await createSession(result.accountId, {
      userAgent: request.headers.get("user-agent") ?? undefined,
      ipAddress: ip === "unknown" ? undefined : ip,
    });

    return NextResponse.json(
      {
        ok: true,
        account: { id: result.accountId, username: result.username, role: "owner" },
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof AdminDeniedError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    // Unique constraint
    if (String(err).includes("unique") || String(err).includes("duplicate")) {
      return NextResponse.json({ error: "Username or email already taken" }, { status: 409 });
    }
    console.error("owner bootstrap failed", err);
    return NextResponse.json({ error: "Bootstrap unavailable" }, { status: 503 });
  }
}
