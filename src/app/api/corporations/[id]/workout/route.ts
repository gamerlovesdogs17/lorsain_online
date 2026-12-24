import { z } from "zod";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { parseJsonBody } from "@/lib/api/validate";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { requireCorporationActionsEnabled } from "@/lib/api/requireCorporationActions";
import { resolveCorporation } from "@/lib/api/corporations/resolveQuery";
import { withAtomicEconomicCommand } from "@/lib/api/withAtomicEconomicCommand";
import { getCurrentTurn } from "@/lib/turn/currentTurn";
import { corporationVotesCollection } from "@/lib/db/repositories/corporationVotes";
import { isCeoActor } from "@/lib/corporations/ceoActor";
import {
  liquidateCorporation,
  loadCorporateWorkoutView,
  restructureCorporation,
} from "@/lib/corporations/insolvency/host";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const workoutBodySchema = z
  .object({
    action: z.enum(["restructure", "liquidate"]),
  })
  .strict();

// GET /api/corporations/[id]/workout — Distress stage, workout plan and creditor recovery history.
// Auth: requireBasicAuth
// Errors: 400, 401, 403, 404
export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const db = await getDb();
    const resolved = await resolveCorporation(db, id);
    if (!resolved.ok) return resolved.response;
    const turn = await getCurrentTurn(db);
    const view = await loadCorporateWorkoutView(db, resolved.corporation._id, turn);
    if (!view) return errorResponse(404, "Corporation workout data is unavailable.");
    return NextResponse.json({
      ...view,
      viewerIsCeo: isCeoActor(resolved.corporation, auth.user),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

// POST /api/corporations/[id]/workout — CEO requests a creditor restructuring or enforcement liquidation.
// Auth: requireBasicAuth
// Errors: 400, 401, 403, 404, 409, 429
async function handlePOST(request: Request, { params }: RouteParams) {
  try {
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(
      `api/corporations/[id]/workout:${auth.user.userId}`,
      10,
      60_000
    );
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const { id } = await params;
    const parsed = await parseJsonBody(request, workoutBodySchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    return await withAtomicEconomicCommand(await getDb(), async (db) => {
      const paused = await requireCorporationActionsEnabled(db);
      if (paused) return paused;
      const resolved = await resolveCorporation(db, id);
      if (!resolved.ok) return resolved.response;
      const corporation = resolved.corporation;
      if (!isCeoActor(corporation, auth.user))
        return errorResponse(403, "Only the CEO can request a corporate workout.");
      const turn = await getCurrentTurn(db);
      if (parsed.data.action === "liquidate") {
        const realShareholders = (corporation.shareholders ?? []).filter((row) => row.shares > 0);
        const ceoIsOnlyRealShareholder =
          realShareholders.length === 1 &&
          realShareholders[0].characterId?.toString() === corporation.ceoId?.toString();
        if (!corporation.isPrivate && !ceoIsOnlyRealShareholder) {
          const passedVote = await corporationVotesCollection<Document>(db).findOne({
            corporationId: corporation._id,
            type: "dissolution",
            status: "passed",
          });
          if (!passedVote)
            return errorResponse(
              403,
              "Public corporations need a passed shareholder dissolution vote before enforcement liquidation."
            );
        }
      }
      const result =
        parsed.data.action === "restructure"
          ? await restructureCorporation(db, corporation._id, turn, {
              source: "api",
              actorCharacterId: auth.user.activeCharacterId?.toString(),
            })
          : await liquidateCorporation(db, corporation._id, turn, {
              source: "api",
              actorCharacterId: auth.user.activeCharacterId?.toString(),
            });
      if (!result.ok) return errorResponse(400, result.reason ?? "The workout could not start.");
      return NextResponse.json({ success: true, result });
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
