import { NextResponse } from "next/server";
import { CANON_ISSUES } from "@lorsain/content/issues";
import { getDb } from "@/lib/db";
import { listNationalIssueSalience } from "@lorsain/db/services/opinion-authoritative";

export async function GET() {
  const salience = await listNationalIssueSalience(getDb()).catch(() => []);
  const byId = Object.fromEntries(salience.map((s) => [s.issueId, s.value]));
  return NextResponse.json({
    issues: CANON_ISSUES.map((issue) => ({
      ...issue,
      publicImportance: byId[issue.id] ?? null,
    })),
  });
}
