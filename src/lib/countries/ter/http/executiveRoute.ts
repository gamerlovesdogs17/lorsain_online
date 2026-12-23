/**
 * GET  /api/country/[code]/executive?resource=executive
 * POST /api/country/[code]/executive?resource=executive
 * Terena cabinet appointments, executive regulations and treaty review.
 */
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { parseJsonBody, schemas } from "@/lib/api/validate";
import { getAuthUser } from "@/lib/auth";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { errorResponse, handleRouteError, statusResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { isTerenaCountryCode, isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { readTerenaExecutivePage } from "@/lib/countries/ter/executive/read";
import {
  appointTerenaMinister,
  castTerenaRegulationVote,
  castTerenaTreatyVote,
  issueTerenaRegulation,
  proposeTerenaTreaty,
  removeTerenaMinister,
} from "@/lib/countries/ter/executive/host";

const executiveActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("appoint_minister"),
    positionId: z.string().trim().min(1).max(80),
    nppId: schemas.objectId,
  }),
  z.object({
    action: z.literal("remove_minister"),
    positionId: z.string().trim().min(1).max(80),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("issue_regulation"),
    kind: z.enum(["major_regulation", "minor_regulation", "directive"]),
    title: z.string().trim().min(1).max(160),
    text: z.string().trim().min(1).max(1200),
    legalBasis: z.string().trim().min(1).max(200),
    scope: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal("vote_regulation"),
    regulationId: schemas.objectId,
    choice: z.enum(["annul", "uphold", "abstain"]),
  }),
  z.object({
    action: z.literal("propose_treaty"),
    title: z.string().trim().min(1).max(160),
    summary: z.string().trim().min(1).max(1200),
    partner: z.string().trim().min(1).max(160),
    category: z.enum(["trade", "defence", "cooperation", "other"]),
  }),
  z.object({
    action: z.literal("vote_treaty"),
    treatyId: schemas.objectId,
    choice: z.enum(["ratify", "reject", "abstain"]),
  }),
]);

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    if (!isTerenaCountryCode(code)) {
      return errorResponse(404, "No Terena executive record for this country");
    }
    const db = await getDb();
    const [authUser, gameState] = await Promise.all([
      getAuthUser().catch(() => null),
      getGameState(db),
    ]);
    const character = authUser
      ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
      : null;
    const model = await readTerenaExecutivePage(db, {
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
      return errorResponse(404, "No Terena executive record for this country");
    }
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(
      `api/country/ter/executive/executive:${auth.user.userId}`,
      30,
      60000
    );
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, executiveActionSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const [character, gameState] = await Promise.all([
      getCharacterByUserId(db, auth.user.userId),
      getGameState(db),
    ]);
    if (!character || !isTerenaCountryId(character.countryId)) {
      return errorResponse(403, "Only a Terena character may use executive powers.");
    }
    const now = new Date();
    const currentTurn = gameState?.currentTurn ?? 0;
    const data = parsed.data;
    if (data.action === "appoint_minister") {
      const result = await appointTerenaMinister(db, {
        actorId: character._id,
        actorKind: "character",
        positionId: data.positionId,
        appointeeKind: "npp",
        appointeeId: new ObjectId(data.nppId),
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "remove_minister") {
      const result = await removeTerenaMinister(db, {
        actorId: character._id,
        actorKind: "character",
        positionId: data.positionId,
        ...(data.reason ? { reason: data.reason } : {}),
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "issue_regulation") {
      const result = await issueTerenaRegulation(db, {
        actorId: character._id,
        actorKind: "character",
        kind: data.kind,
        title: data.title,
        text: data.text,
        legalBasis: data.legalBasis,
        scope: data.scope,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "vote_regulation") {
      const result = await castTerenaRegulationVote(db, {
        characterId: character._id,
        regulationId: new ObjectId(data.regulationId),
        choice: data.choice,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "propose_treaty") {
      const result = await proposeTerenaTreaty(db, {
        actorId: character._id,
        actorKind: "character",
        title: data.title,
        summary: data.summary,
        partner: data.partner,
        category: data.category,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    const result = await castTerenaTreatyVote(db, {
      characterId: character._id,
      treatyId: new ObjectId(data.treatyId),
      choice: data.choice,
      now,
      currentTurn,
    });
    return statusResponse(result.status, result.body);
  } catch (error) {
    return handleRouteError(error);
  }
}
