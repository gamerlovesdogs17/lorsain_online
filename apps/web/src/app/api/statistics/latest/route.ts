import { NextResponse } from "next/server";
import { latestNationalStatistics } from "@lorsain/db/services/statistics-authoritative";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const observations = await latestNationalStatistics(getDb());
    return NextResponse.json({ observations });
  } catch (err) {
    console.error("statistics latest failed", err);
    return NextResponse.json({ observations: [], error: "unavailable" }, { status: 200 });
  }
}
