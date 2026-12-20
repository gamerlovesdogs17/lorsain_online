import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { handleRouteError } from "@/lib/api/errors";
import { loadTerenaFactions } from "@/lib/countries/ter/politics/factions";

export async function GET() {
  try {
    const db = await getDb();
    const directory = await loadTerenaFactions(db);
    return NextResponse.json(directory, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const runtime = "nodejs";
