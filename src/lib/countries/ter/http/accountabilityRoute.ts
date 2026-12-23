/**
 * GET  /api/country/[code]/executive?resource=accountability
 * POST /api/country/[code]/executive?resource=accountability
 * Terena presidential recall, impeachment and emergency authority records.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { parseJsonBody } from "@/lib/api/validate";
import { getAuthUser } from "@/lib/auth";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { errorResponse, handleRouteError, statusResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { isTerenaCountryCode, isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { readTerenaAccountability } from "@/lib/countries/ter/executive/accountability/read";
import {
  castTerenaEmergencyAssemblyVote,
  castTerenaImpeachmentAssemblyVote,
  castTerenaRecallAssemblyVote,
  castTerenaRecallNationalVote,
  declareTerenaEmergency,
  fileTerenaEmergencyTermination,
  fileTerenaImpeachment,
  fileTerenaRecallReferral,
  requestTerenaEmergencyExtension,
} from "@/lib/countries/ter/executive/accountability/commands";

const accountabilityActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("file_recall") }),
  z.object({
    action: z.literal("vote_recall_assembly"),
    motionId: z.string().trim().min(1).max(120),
    choice: z.enum(["for", "against", "abstain"]),
  }),
  z.object({
    action: z.literal("vote_recall_national"),
    motionId: z.string().trim().min(1).max(120),
    choice: z.enum(["remove", "retain", "abstain"]),
  }),
  z.object({
    action: z.literal("file_impeachment"),
    targetOffice: z.enum(["president", "minister", "speaker"]).optional(),
    targetOfficeId: z.string().trim().min(1).max(120).optional(),
  }),
  z.object({
    action: z.literal("vote_impeachment_assembly"),
    motionId: z.string().trim().min(1).max(120),
    choice: z.enum(["for", "against", "abstain"]),
  }),
  z.object({
    action: z.literal("declare_emergency"),
    reason: z.string().trim().min(1).max(500),
    scope: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("request_emergency_extension"),
    emergencyId: z.string().trim().min(1).max(120),
    days: z.number().int().min(1).max(30),
  }),
  z.object({
    action: z.literal("file_emergency_termination"),
    emergencyId: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal("vote_emergency_assembly"),
    emergencyId: z.string().trim().min(1).max(120),
    motionId: z.string().trim().min(1).max(120),
    choice: z.enum(["for", "against", "abstain"]),
  }),
]);

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    if (!isTerenaCountryCode(code)) {
      return errorResponse(404, "No Terena accountability record for this country");
    }
    const db = await getDb();
    const [authUser, gameState] = await Promise.all([
      getAuthUser().catch(() => null),
      getGameState(db),
    ]);
    const character = authUser
      ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
      : null;
    const model = await readTerenaAccountability(db, {
      ...(character?._id ? { viewerCharacterId: character._id } : {}),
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
      return errorResponse(404, "No Terena accountability record for this country");
    }
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(
      `api/country/ter/executive/accountability:${auth.user.userId}`,
      30,
      60000
    );
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, accountabilityActionSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const [character, gameState] = await Promise.all([
      getCharacterByUserId(db, auth.user.userId),
      getGameState(db),
    ]);
    if (!character || !isTerenaCountryId(character.countryId)) {
      return errorResponse(
        403,
        "Only a Terena character may take part in accountability proceedings."
      );
    }
    const now = new Date();
    const currentTurn = gameState?.currentTurn ?? 0;
    const data = parsed.data;
    if (data.action === "file_recall") {
      const result = await fileTerenaRecallReferral(db, {
        characterId: character._id,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "vote_recall_assembly") {
      const result = await castTerenaRecallAssemblyVote(db, {
        characterId: character._id,
        motionId: data.motionId,
        choice: data.choice,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "vote_recall_national") {
      const result = await castTerenaRecallNationalVote(db, {
        characterId: character._id,
        motionId: data.motionId,
        choice: data.choice,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "file_impeachment") {
      const result = await fileTerenaImpeachment(db, {
        characterId: character._id,
        ...(data.targetOffice ? { targetOffice: data.targetOffice } : {}),
        ...(data.targetOfficeId ? { targetOfficeId: data.targetOfficeId } : {}),
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "vote_impeachment_assembly") {
      const result = await castTerenaImpeachmentAssemblyVote(db, {
        characterId: character._id,
        motionId: data.motionId,
        choice: data.choice,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "declare_emergency") {
      const result = await declareTerenaEmergency(db, {
        characterId: character._id,
        reason: data.reason,
        ...(data.scope ? { scope: data.scope } : {}),
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "request_emergency_extension") {
      const result = await requestTerenaEmergencyExtension(db, {
        characterId: character._id,
        emergencyId: data.emergencyId,
        days: data.days,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    if (data.action === "file_emergency_termination") {
      const result = await fileTerenaEmergencyTermination(db, {
        characterId: character._id,
        emergencyId: data.emergencyId,
        now,
        currentTurn,
      });
      return statusResponse(result.status, result.body);
    }
    const result = await castTerenaEmergencyAssemblyVote(db, {
      characterId: character._id,
      emergencyId: data.emergencyId,
      motionId: data.motionId,
      choice: data.choice,
      now,
      currentTurn,
    });
    return statusResponse(result.status, result.body);
  } catch (error) {
    return handleRouteError(error);
  }
}
