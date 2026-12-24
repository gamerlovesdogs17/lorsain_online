import { NextResponse } from "next/server";
import { z } from "zod";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { parseJsonBody } from "@/lib/api/validate";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { getDb } from "@/lib/mongodb";
import { getGameState } from "@/lib/gameState";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { countryHasFeature } from "@/lib/countries/rules/countryFeatures";
import {
  castTerenaProvincialMotionBallot,
  openTerenaProvincialMotion,
  readTerenaProvincialInstitutions,
  resolveTerenaProvincialMotion,
  resolveTerenaProvincialRatification,
} from "@/lib/countries/ter/provincialAssemblies";
import { terenaCivilDateAtTurn } from "@/lib/countries/ter/rules/presidentialElection";
import geography from "@/lib/countries/ter/data/terena_geography.json";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("open_motion"),
    provinceId: z.string().regex(/^(P\d{2}|FDV)$/),
    title: z.string().trim().min(4).max(160),
    subject: z.string().trim().min(4).max(240),
    kind: z.enum([
      "priority",
      "petition",
      "intergovernmental_request",
      "constitutional_memorial",
      "leadership",
    ]),
    candidateIdentity: z.string().min(3).max(80).optional(),
  }),
  z.object({
    action: z.literal("cast_ballot"),
    motionId: z.string().min(6).max(64),
    organizationId: z.string().min(3).max(80),
    vote: z.enum(["for", "against", "abstain"]),
  }),
  z.object({
    action: z.literal("resolve_motion"),
    motionId: z.string().min(6).max(64),
  }),
  z.object({
    action: z.literal("resolve_ratification"),
    proposalId: z.string().min(6).max(64),
  }),
]);

type RouteContext = { params: Promise<{ code: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const code = (await params).code.toUpperCase();
    if (!countryHasFeature("terApi", code)) return errorResponse(404, "No Terena provinces here");
    const db = await getDb();
    const institutions = await readTerenaProvincialInstitutions(db);
    return NextResponse.json(
      {
        ...institutions,
        provinces: geography.provinces.map((row) => ({ id: row.id, name: row.name })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

async function handlePOST(request: Request, { params }: RouteContext) {
  try {
    const code = (await params).code.toUpperCase();
    if (!countryHasFeature("terApi", code)) return errorResponse(404, "No Terena provinces here");
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const parsed = await parseJsonBody(request, bodySchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const game = await getGameState(db);
    const turn = game?.currentTurn ?? 1;
    const date = terenaCivilDateAtTurn(turn, game?.startingYear ?? 2028, {
      preIterationActive: game?.preIteration?.active,
      preIterationTurns: game?.preIterationTurns,
    });
    const character = await getCharacterByUserId(db, auth.user.userId);
    if (!character) return errorResponse(403, "A signed-in Terenan character is required.");
    const identity = `player:${character._id.toHexString()}`;

    if (parsed.data.action === "open_motion") {
      const result = await openTerenaProvincialMotion(db, {
        provinceId: parsed.data.provinceId,
        title: parsed.data.title,
        subject: parsed.data.subject,
        kind: parsed.data.kind,
        sponsorIdentity: identity,
        candidateIdentity: parsed.data.candidateIdentity,
        turn,
        date,
      });
      if (!result.ok) return errorResponse(400, result.error);
      return NextResponse.json(result, { status: 201 });
    }

    if (parsed.data.action === "cast_ballot") {
      const result = await castTerenaProvincialMotionBallot(db, {
        motionId: parsed.data.motionId,
        organizationId: parsed.data.organizationId,
        identity,
        vote: parsed.data.vote,
        turn,
      });
      if (!result.ok) return errorResponse(400, result.error);
      return NextResponse.json(result);
    }

    if (parsed.data.action === "resolve_motion") {
      const result = await resolveTerenaProvincialMotion(db, {
        motionId: parsed.data.motionId,
        turn,
        date,
      });
      if (!result.ok) return errorResponse(400, result.error);
      return NextResponse.json(result);
    }

    const result = await resolveTerenaProvincialRatification(db, {
      proposalId: parsed.data.proposalId,
      turn,
      date,
    });
    if (!result.ok) return errorResponse(400, result.error);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
