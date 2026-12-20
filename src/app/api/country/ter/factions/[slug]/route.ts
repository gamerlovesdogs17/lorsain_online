import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { loadTerenaFaction } from "@/lib/countries/ter/politics/factions";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const db = await getDb();
    const viewer = await getAuthUserWithCharacter().catch(() => null);
    const detail = await loadTerenaFaction(db, slug, viewer?.character?._id.toString() ?? null);
    if (!detail) return errorResponse(404, "Faction not found");
    return NextResponse.json(detail, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const runtime = "nodejs";
