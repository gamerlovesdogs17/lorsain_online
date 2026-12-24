/**
 * GET  /api/country/[code]/legislature/speaker — Terena Speaker election and history.
 * POST /api/country/[code]/legislature/speaker — nominate | withdraw | vote (seated human members only).
 */
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { parseJsonBody } from "@/lib/api/validate";
import { getAuthUser } from "@/lib/auth";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import {
  castTerenaSpeakerBallot,
  nominateSelfForTerenaSpeaker,
  withdrawTerenaSpeakerCandidacy,
} from "@/lib/countries/ter/legislature/speakerElectionCommands";
import { readTerenaSpeakerElection } from "@/lib/countries/ter/legislature/speakerElectionRead";
import { isTerenaCountryCode, isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const speakerActionSchema = z.object({
  action: z.enum(["nominate", "withdraw", "vote"]),
  candidateId: z.string().optional(),
});

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    if (!isTerenaCountryCode(code))
      return errorResponse(404, "No Speaker election for this country");
    const db = await getDb();
    const [authUser, gameState] = await Promise.all([
      getAuthUser().catch(() => null),
      getGameState(db),
    ]);
    const character = authUser
      ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
      : null;
    const model = await readTerenaSpeakerElection(db, {
      viewerCharacterId: character?._id ?? null,
      currentTurn: gameState?.currentTurn ?? 0,
    });
    return NextResponse.json(model);
  } catch (error) {
    return handleRouteError(error);
  }
}

async function handlePOST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    if (!isTerenaCountryCode(code))
      return errorResponse(404, "No Speaker election for this country");
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(
      `api/country/ter/legislature/speaker:${auth.user.userId}`,
      30,
      60000
    );
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, speakerActionSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const { action, candidateId } = parsed.data;
    const db = await getDb();
    const [character, gameState] = await Promise.all([
      getCharacterByUserId(db, auth.user.userId),
      getGameState(db),
    ]);
    if (!character || !isTerenaCountryId(character.countryId))
      return errorResponse(403, "Only a Terena character may take part in the Speaker election");
    const currentTurn = gameState?.currentTurn ?? 0;
    const now = new Date();
    if (action === "nominate") {
      const result = await nominateSelfForTerenaSpeaker(db, {
        characterId: character._id,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (action === "withdraw") {
      const result = await withdrawTerenaSpeakerCandidacy(db, {
        characterId: character._id,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    const rawCandidateId = candidateId ?? "";
    if (!ObjectId.isValid(rawCandidateId))
      return errorResponse(400, "A valid candidateId is required to vote");
    const result = await castTerenaSpeakerBallot(db, {
      characterId: character._id,
      candidateId: new ObjectId(rawCandidateId),
      now,
      currentTurn,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
