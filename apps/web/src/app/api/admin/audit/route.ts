import { NextResponse } from "next/server";
import { recentAuditLog } from "@lorsain/db/services/admin";
import { getDb } from "@/lib/db";
import { adminFail, requireAdminRequest } from "@/lib/admin-api";

export async function GET() {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const entries = await recentAuditLog(getDb(), gate.actor, 50);
    return NextResponse.json({ entries });
  } catch (err) {
    return adminFail(err);
  }
}
