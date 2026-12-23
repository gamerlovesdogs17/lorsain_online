import { NextResponse } from "next/server";
import { z } from "zod";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { parseJsonBody } from "@/lib/api/validate";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { getDb } from "@/lib/mongodb";
import { getGameState } from "@/lib/gameState";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { countryHasFeature } from "@/lib/countries/rules/countryFeatures";
import { readTerenaGovernorDisplayData } from "@/lib/countries/ter/governorRead";
import {
  castTerenaGovernorBallot,
  fileTerenaGovernorCandidacy,
} from "@/lib/countries/ter/governors";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("file_candidacy"),
    provinceId: z.string().regex(/^(FDV|P\d{2})$/),
  }),
  z.object({
    action: z.literal("cast_ballot"),
    electionId: z.string().min(6).max(64),
    rankings: z.array(z.string().min(6).max(64)).min(1).max(20),
  }),
]);

type RouteContext = { params: Promise<{ code: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const code = (await params).code.toUpperCase();
    if (!countryHasFeature("terApi", code)) return errorResponse(404, "No Terena governors here");
    const db = await getDb();
    const data = await readTerenaGovernorDisplayData(db);
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const code = (await params).code.toUpperCase();
    if (!countryHasFeature("terApi", code)) return errorResponse(404, "No Terena governors here");
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const parsed = await parseJsonBody(request, bodySchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const game = await getGameState(db);
    const currentTurn = game?.currentTurn ?? 1;
    const character = await getCharacterByUserId(db, auth.user.userId);
    if (!character || character.countryId !== "TER")
      return errorResponse(403, "A signed-in Terenan character is required.");
    if (parsed.data.action === "file_candidacy") {
      const result = await fileTerenaGovernorCandidacy(db, {
        provinceId: parsed.data.provinceId,
        actor: { kind: "player", id: character._id },
        now: new Date(),
        currentTurn,
      });
      if (!result.allowed) return errorResponse(400, result.message);
      return NextResponse.json(result, { status: result.applied ? 201 : 200 });
    }
    const result = await castTerenaGovernorBallot(db, {
      electionId: parsed.data.electionId,
      voterCharacterId: character._id,
      rankings: parsed.data.rankings,
      now: new Date(),
      currentTurn,
    });
    if (!result.allowed) return errorResponse(400, result.message);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
