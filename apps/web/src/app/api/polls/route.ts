import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { listPublishedPolls, pollingAverage } from "@lorsain/db/services/polling-authoritative";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const pollsterId = url.searchParams.get("pollsterId") ?? undefined;
  const db = getDb();
  const polls = await listPublishedPolls(db, { pollsterId, limit: 40 });
  const average = await pollingAverage(db);
  return NextResponse.json({ polls, average });
}
