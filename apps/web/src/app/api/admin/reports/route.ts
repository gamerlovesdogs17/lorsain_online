import { NextResponse } from "next/server";
import { listOpenReports } from "@lorsain/db/services/admin";
import { getDb } from "@/lib/db";
import { adminFail, requireAdminRequest } from "@/lib/admin-api";

export async function GET() {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const reports = await listOpenReports(getDb(), gate.actor);
    return NextResponse.json({ reports });
  } catch (err) {
    return adminFail(err);
  }
}
