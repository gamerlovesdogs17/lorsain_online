/**
 * GET  /api/country/[code]/legislature/leadership — Assembly leadership directory.
 * POST /api/country/[code]/legislature/leadership — candidacy, ballot, challenge and leader actions.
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
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { isTerenaCountryCode, isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import {
  castTerenaAssemblyLeadershipBallot,
  issueTerenaWhipRecommendation,
  nominateForTerenaAssemblyLeadership,
  openTerenaLeadershipChallenge,
  setTerenaFloorLeaderPriority,
  withdrawTerenaAssemblyLeadershipCandidacy,
} from "@/lib/countries/ter/legislature/leadership/host";
import { readTerenaAssemblyLeadership } from "@/lib/countries/ter/legislature/leadership/read";

const actionSchema = z.object({
  action: z.enum(["nominate", "withdraw", "vote", "challenge", "recommendWhip", "floorPriority"]),
  office: z.enum(["floorLeader", "whip"]).optional(),
  electionId: z.string().optional(),
  candidateId: z.string().optional(),
  billId: z.string().optional(),
  recommendation: z.enum(["support", "oppose", "abstain"]).optional(),
  priority: z.enum(["priority", "oppose"]).optional(),
  note: z.string().trim().max(280).optional(),
});

function validObjectId(value: string | undefined): ObjectId | null {
  return value && ObjectId.isValid(value) ? new ObjectId(value) : null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    if (!isTerenaCountryCode(code))
      return errorResponse(404, "Assembly leadership is only available for Terena");
    const db = await getDb();
    const [authUser, gameState] = await Promise.all([
      getAuthUser().catch(() => null),
      getGameState(db),
    ]);
    const character = authUser
      ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
      : null;
    const model = await readTerenaAssemblyLeadership(db, {
      currentTurn: gameState?.currentTurn ?? 0,
      viewerCharacterId: character?._id ?? null,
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
      return errorResponse(404, "Assembly leadership is only available for Terena");
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(
      `api/country/ter/legislature/leadership:${auth.user.userId}`,
      30,
      60_000
    );
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, actionSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const [character, gameState] = await Promise.all([
      getCharacterByUserId(db, auth.user.userId),
      getGameState(db),
    ]);
    if (!character || !isTerenaCountryId(character.countryId))
      return errorResponse(403, "Only a Terena character may take part in Assembly leadership.");
    const currentTurn = gameState?.currentTurn ?? 0;
    const now = new Date();
    const body = parsed.data;

    if (body.action === "nominate" || body.action === "withdraw" || body.action === "challenge") {
      if (!body.office) return errorResponse(400, "An office is required.");
      const result =
        body.action === "nominate"
          ? await nominateForTerenaAssemblyLeadership(db, {
              characterId: character._id,
              office: body.office,
              now,
              currentTurn,
            })
          : body.action === "withdraw"
            ? await withdrawTerenaAssemblyLeadershipCandidacy(db, {
                characterId: character._id,
                office: body.office,
                now,
                currentTurn,
              })
            : await openTerenaLeadershipChallenge(db, {
                challengerCharacterId: character._id,
                office: body.office,
                now,
                currentTurn,
              });
      return NextResponse.json(result.body, { status: result.status });
    }

    if (body.action === "vote") {
      const electionId = validObjectId(body.electionId);
      const candidateId = validObjectId(body.candidateId);
      if (!electionId || !candidateId)
        return errorResponse(400, "A valid electionId and candidateId are required to vote.");
      const result = await castTerenaAssemblyLeadershipBallot(db, {
        characterId: character._id,
        electionId,
        candidateId,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }

    const billId = validObjectId(body.billId);
    if (!billId) return errorResponse(400, "A valid billId is required.");
    const party = character.party ?? "independent";
    if (body.action === "recommendWhip") {
      if (!body.recommendation) return errorResponse(400, "A whip recommendation is required.");
      const result = await issueTerenaWhipRecommendation(db, {
        characterId: character._id,
        party,
        billId,
        recommendation: body.recommendation,
        note: body.note ?? null,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (!body.priority) return errorResponse(400, "A floor priority is required.");
    const result = await setTerenaFloorLeaderPriority(db, {
      characterId: character._id,
      party,
      billId,
      priority: body.priority,
      note: body.note ?? null,
      now,
      currentTurn,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
