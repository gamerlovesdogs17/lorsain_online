import { NextResponse } from "next/server";
import { loadAdminDashboard } from "@lorsain/db/services/admin";
import { getDb } from "@/lib/db";
import { adminFail, requireAdminRequest } from "@/lib/admin-api";

export async function GET() {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const data = await loadAdminDashboard(getDb(), gate.actor);
    return NextResponse.json({
      population: data.population,
      openReportCount: data.openReportCount,
      openAppealCount: data.openAppealCount,
    });
  } catch (err) {
    return adminFail(err);
  }
}
