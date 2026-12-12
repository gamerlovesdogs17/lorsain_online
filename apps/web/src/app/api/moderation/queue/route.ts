import { NextResponse } from "next/server";
import { eq, desc } from "@lorsain/db/drizzle";
import { contentReports, politicians, accounts } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (account.role !== "moderator" && account.role !== "admin" && account.role !== "owner") {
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
