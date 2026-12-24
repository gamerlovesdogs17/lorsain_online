import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { requireAuthWithCharacter } from "@/lib/api/requireAuth";
import { parseJsonBody } from "@/lib/api/validate";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { withNoStore } from "@/lib/api/withNoStore";
import { getGameTime } from "@/lib/time/gameTime";
import { HEX_OBJECT_ID_REGEX } from "@/lib/utils/objectIdHex";
import {
  castTerenaHumanAssemblyBallot,
  readTerenaHumanAssemblyBallot,
} from "@/lib/countries/ter/elections/humanAssemblyBallot";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const castBallotSchema = z.object({
  electionId: z.string().regex(HEX_OBJECT_ID_REGEX, "Invalid election identifier."),
  preferences: z
    .array(z.string().regex(HEX_OBJECT_ID_REGEX, "Invalid candidate identifier."))
    .min(1, "Rank at least one candidate on your ballot.")
    .max(200, "Too many ranked choices."),
});

const readBallotQuerySchema = z.object({
  electionId: z.string().regex(HEX_OBJECT_ID_REGEX, "Invalid election identifier."),
});

// GET /api/country/ter/assembly/ballot?electionId=... — read the signed-in
// character's own Terena Assembly ballot. Individual ballots are never public.
async function getHandler(request: Request) {
  try {
    const authResult = await requireAuthWithCharacter();
    if (!authResult.ok) return authResult.response;
    if (authResult.user.isBanned) return errorResponse(403, "Account is banned");
    const url = new URL(request.url);
    const parsed = readBallotQuerySchema.safeParse({
      electionId: url.searchParams.get("electionId") ?? "",
    });
    if (!parsed.success)
      return errorResponse(400, parsed.error.issues[0]?.message ?? "Invalid request.");
    const db = await getDb();
    const ballot = await readTerenaHumanAssemblyBallot(
      db,
      new ObjectId(parsed.data.electionId),
      authResult.user.character._id
    );
    return NextResponse.json({
      ballot: ballot
        ? {
            electionId: ballot.electionId.toHexString(),
            constituencyId: ballot.constituencyId,
            preferences: ballot.preferences,
            castAtTurn: ballot.castAtTurn,
          }
        : null,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

// POST /api/country/ter/assembly/ballot — cast an immutable ranked ballot in
// an open Terena Assembly contest. Auth: requireAuthWithCharacter. The command
// enforces residency, the election window, the active candidate field and one
// ballot per character per election.
async function postHandler(request: Request) {
  try {
    const authResult = await requireAuthWithCharacter();
    if (!authResult.ok) return authResult.response;
    if (authResult.user.isBanned) return errorResponse(403, "Account is banned");
    const limit = checkRateLimit(`assembly-ballot:${authResult.user.userId}`, 30, 60_000);
    if (!limit.ok) return rateLimitResponse(limit.retryAfter);
    const parsed = await parseJsonBody(request, castBallotSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const gameTime = await getGameTime();
    const result = await castTerenaHumanAssemblyBallot(db, {
      electionId: new ObjectId(parsed.data.electionId),
      characterId: authResult.user.character._id,
      preferences: parsed.data.preferences,
      now: gameTime.effectiveNow,
      currentTurn: gameTime.currentTurn,
    });
    if (!result.ok) return errorResponse(result.status, result.message);
    return NextResponse.json({
      ballot: {
        electionId: result.electionId,
        ballotId: result.ballotId,
        constituencyId: result.constituencyId,
        preferences: result.preferences,
        castAtTurn: result.castAtTurn,
      },
      message: result.message,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const GET = withNoStore(getHandler);
const handlePOST = withNoStore(postHandler);

export const POST = withWorldMutationRoute(handlePOST);
