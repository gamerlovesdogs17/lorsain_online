import { NextResponse } from "next/server";
import { desc, sql } from "@lorsain/db/drizzle";
import { scheduleNationalAssemblyGeneralElection } from "@lorsain/db/services/national-elections";
import { elections } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";

/**
 * Schedule a full 48-constituency National Assembly general election cycle.
 * Admin/moderator only in invite-only closed community.
 */
export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (
    account.role !== "owner" &&
    account.role !== "admin" &&
    account.role !== "moderator"
  ) {
    return NextResponse.json({ error: "Admin or moderator required" }, { status: 403 });
  }

  let fast = false;
  try {
    const body = await request.json();
    fast = body?.fast === true;
  } catch {
    /* empty body ok */
  }

  const result = await scheduleNationalAssemblyGeneralElection(getDb(), {
    fast,
    titlePrefix: "National Assembly general election",
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    cycleId: result.cycleId,
    constituencyCount: result.constituencyCount,
    electionIds: result.electionIds,
    windows: {
      filingCloses: result.windows.filingCloses.toISOString(),
      campaignCloses: result.windows.campaignCloses.toISOString(),
      votingCloses: result.windows.votingCloses.toISOString(),
    },
  });
}

export async function GET() {
  const db = getDb();
  const rows = await db
    .select({
      cycleId: sql<string>`${elections.resultSummary}->>'nationalCycleId'`,
      constituencies: sql<number>`count(*)::int`,
      openedAt: sql<Date>`min(${elections.scheduledAt})`,
      anyResolved: sql<boolean>`bool_or(${elections.status} = 'resolved')`,
      allResolved: sql<boolean>`bool_and(${elections.status} = 'resolved')`,
    })
    .from(elections)
    .where(
      sql`${elections.electionType} = 'assembly_stv_constituency' and ${elections.resultSummary} ? 'nationalCycleId'`,
    )
    .groupBy(sql`${elections.resultSummary}->>'nationalCycleId'`)
    .orderBy(desc(sql`min(${elections.scheduledAt})`))
    .limit(10);

  return NextResponse.json({ cycles: rows });
}
