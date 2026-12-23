/**
 * GET  /api/country/[code]/executive/censure - Terena cabinet, motions and history.
 * POST /api/country/[code]/executive/censure - file a motion or cast a vote (seated human members only).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { parseJsonBody, schemas } from "@/lib/api/validate";
import { getAuthUser } from "@/lib/auth";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { errorResponse, handleRouteError, statusResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import {
  castTerenaCensureVote,
  fileTerenaCensureMotion,
} from "@/lib/countries/ter/executive/censure/commands";
import { readTerenaCensure } from "@/lib/countries/ter/executive/censure/read";
import { isTerenaCountryCode, isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { ObjectId } from "mongodb";

const censureActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("file"),
    positionId: z.string().trim().min(1).max(80),
    statement: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("vote"),
    motionId: schemas.objectId,
    choice: z.enum(["censure", "oppose", "abstain"]),
  }),
]);

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    if (!isTerenaCountryCode(code)) {
      return errorResponse(404, "No Terena censure record for this country");
    }
    const db = await getDb();
    const [authUser, gameState] = await Promise.all([
      getAuthUser().catch(() => null),
      getGameState(db),
    ]);
    const character = authUser
      ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
      : null;
    const model = await readTerenaCensure(db, {
      viewerCharacterId: character?._id ?? null,
      currentTurn: gameState?.currentTurn ?? 0,
    });
    return NextResponse.json(model);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    if (!isTerenaCountryCode(code)) {
      return errorResponse(404, "No Terena censure record for this country");
    }
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(
      `api/country/ter/executive/censure:${auth.user.userId}`,
      30,
      60000
    );
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, censureActionSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const [character, gameState] = await Promise.all([
      getCharacterByUserId(db, auth.user.userId),
      getGameState(db),
    ]);
    if (!character || !isTerenaCountryId(character.countryId)) {
      return errorResponse(403, "Only a Terena character may take part in Assembly censure.");
    }
    const now = new Date();
    const currentTurn = gameState?.currentTurn ?? 0;
    if (parsed.data.action === "file") {
      const result = await fileTerenaCensureMotion(db, {
        characterId: character._id,
        positionId: parsed.data.positionId,
        statement: parsed.data.statement,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    const result = await castTerenaCensureVote(db, {
      characterId: character._id,
      motionId: new ObjectId(parsed.data.motionId),
      choice: parsed.data.choice,
      now,
      currentTurn,
    });
    return statusResponse(result.status, result.body);
  } catch (error) {
    return handleRouteError(error);
  }
}
