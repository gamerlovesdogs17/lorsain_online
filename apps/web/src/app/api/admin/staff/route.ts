import { NextResponse } from "next/server";
import {
  AdminDeniedError,
  appointStaff,
  listStaffAccounts,
  revokeStaff,
} from "@lorsain/db/services/admin";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { requireAdminPasswordConfirm } from "@/lib/admin-api";
import { getDb } from "@/lib/db";

const attempts = new Map<string, number[]>();

function allowStaffMutation(accountId: string) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const stamps = (attempts.get(accountId) ?? []).filter((t) => now - t < windowMs);
  if (stamps.length >= 20) {
    attempts.set(accountId, stamps);
    return false;
  }
  stamps.push(now);
  attempts.set(accountId, stamps);
  return true;
}

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const gate = rejectIfSuspended(account);
  if (gate) return gate;

  try {
    const staff = await listStaffAccounts(getDb(), {
      id: account.id,
      username: account.username,
      role: account.role,
    });
    return NextResponse.json({ staff });
  } catch (err) {
    if (err instanceof AdminDeniedError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const gate = rejectIfSuspended(account);
  if (gate) return gate;
  if (!allowStaffMutation(account.id)) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let body: {
    action?: string;
    targetAccountId?: string;
    targetUsername?: string;
    role?: "admin" | "moderator";
    reason?: string;
    confirmPassword?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const actor = { id: account.id, username: account.username, role: account.role };
  const reauth = await requireAdminPasswordConfirm(actor, body.confirmPassword);
  if (!reauth.ok) return reauth.response;

  try {
    if (body.action === "appoint") {
      if ((!body.targetAccountId && !body.targetUsername) || !body.role || !body.reason) {
        return NextResponse.json(
          { error: "targetAccountId or targetUsername, role, and reason required" },
          { status: 400 },
        );
      }
      const result = await appointStaff(getDb(), actor, {
        targetAccountId: body.targetAccountId,
        targetUsername: body.targetUsername,
        role: body.role,
        reason: body.reason,
      });
      return NextResponse.json(result);
    }
    if (body.action === "revoke") {
      if (!body.targetAccountId || !body.reason) {
        return NextResponse.json({ error: "targetAccountId and reason required" }, { status: 400 });
      }
      const result = await revokeStaff(getDb(), actor, {
        targetAccountId: body.targetAccountId,
        reason: body.reason,
      });
      return NextResponse.json(result);
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    if (err instanceof AdminDeniedError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
