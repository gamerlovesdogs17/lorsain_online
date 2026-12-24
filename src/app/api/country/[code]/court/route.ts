import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { parseJsonBody } from "@/lib/api/validate";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { getDb } from "@/lib/mongodb";
import { getGameState } from "@/lib/gameState";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { countryHasFeature } from "@/lib/countries/rules/countryFeatures";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import {
  castTerenaJusticeCaseVote,
  castTerenaJusticeConfirmationBallot,
  decideTerenaConstitutionalCase,
  fileTerenaConstitutionalCase,
  getTerenaCourtReadModel,
  nominateTerenaJustice,
  resolveTerenaJusticeConfirmation,
} from "@/lib/countries/ter/judicial";
import { terenaCivilDateAtTurn } from "@/lib/countries/ter/rules/presidentialElection";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("nominate"),
    seatIndex: z.number().int().min(0).max(8),
    nomineeKind: z.enum(["npp", "player"]),
    nomineeId: z.string().regex(/^[a-f\d]{24}$/i),
  }),
  z.object({
    action: z.literal("confirmation_vote"),
    nominationId: z.string().min(6).max(64),
    vote: z.enum(["for", "against", "abstain"]),
  }),
  z.object({
    action: z.literal("resolve_confirmation"),
    nominationId: z.string().min(6).max(64),
  }),
  z.object({
    action: z.literal("file_case"),
    title: z.string().trim().min(4).max(160),
    kind: z.enum([
      "constitutional_review",
      "competence_dispute",
      "emergency_review",
      "impeachment",
    ]),
    ground: z.enum(["manifest", "proportionality", "competence", "procedure"]),
    challengedType: z.enum(["bill", "executive_act", "provincial_act", "emergency", "official"]),
    challengedId: z.string().trim().max(64).optional(),
    question: z.string().trim().min(8).max(500),
  }),
  z.object({
    action: z.literal("case_vote"),
    caseId: z.string().min(6).max(64),
    vote: z.enum(["strike", "uphold", "recuse"]),
  }),
  z.object({
    action: z.literal("decide_case"),
    caseId: z.string().min(6).max(64),
  }),
]);

type RouteContext = { params: Promise<{ code: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const code = (await params).code.toUpperCase();
    if (!countryHasFeature("terApi", code)) return errorResponse(404, "No Terena court here");
    const db = await getDb();
    return NextResponse.json(await getTerenaCourtReadModel(db), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

async function handlePOST(request: Request, { params }: RouteContext) {
  try {
    const code = (await params).code.toUpperCase();
    if (!countryHasFeature("terApi", code)) return errorResponse(404, "No Terena court here");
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
    const playerIdentity = `player:${character._id.toHexString()}`;
    const seatedIn = async (officeType: string) =>
      electedOfficialsCollection(db).findOne(
        {
          countryId: "TER",
          officeType,
          seatsHeld: { $gt: 0 },
          characterId: character._id,
        },
        { projection: { _id: 1 } }
      );

    if (parsed.data.action === "nominate") {
      if (!(await seatedIn("president")))
        return errorResponse(403, "Only the sitting President may nominate a Justice.");
      const result = await nominateTerenaJustice(db, {
        seatIndex: parsed.data.seatIndex,
        nominee: { kind: parsed.data.nomineeKind, id: new ObjectId(parsed.data.nomineeId) },
        turn,
        date,
      });
      if (!result.ok) return errorResponse(400, result.error);
      return NextResponse.json(result, { status: 201 });
    }

    if (parsed.data.action === "confirmation_vote") {
      if (!(await seatedIn("terAssembly")))
        return errorResponse(403, "Only sitting Assembly members may vote on confirmations.");
      const result = await castTerenaJusticeConfirmationBallot(db, {
        nominationId: parsed.data.nominationId,
        voterKey: playerIdentity,
        vote: parsed.data.vote,
        turn,
      });
      if (!result.ok) return errorResponse(400, result.error);
      return NextResponse.json(result);
    }

    if (parsed.data.action === "resolve_confirmation") {
      const result = await resolveTerenaJusticeConfirmation(db, {
        nominationId: parsed.data.nominationId,
        turn,
        date,
      });
      if (!result.ok) return errorResponse(400, result.error);
      return NextResponse.json(result);
    }

    if (parsed.data.action === "file_case") {
      if (!isTerenaCountry(character.countryId))
        return errorResponse(403, "Only Terenan public officials and citizens may file a case.");
      const result = await fileTerenaConstitutionalCase(db, {
        title: parsed.data.title,
        kind: parsed.data.kind,
        ground: parsed.data.ground,
        challengedType: parsed.data.challengedType,
        challengedId: parsed.data.challengedId || undefined,
        filedBy: character.name ?? playerIdentity,
        question: parsed.data.question,
        turn,
        date,
      });
      if (!result.ok) return errorResponse(400, result.error);
      return NextResponse.json(result, { status: 201 });
    }

    if (parsed.data.action === "case_vote") {
      const seatedJustice = await seatedIn("constitutional_court_justice");
      if (!seatedJustice)
        return errorResponse(403, "Only a seated Justice may vote in a constitutional case.");
      const result = await castTerenaJusticeCaseVote(db, {
        caseId: parsed.data.caseId,
        justiceIdentity: playerIdentity,
        vote: parsed.data.vote,
        turn,
      });
      if (!result.ok) return errorResponse(400, result.error);
      return NextResponse.json(result);
    }

    const seatedJustice = await seatedIn("constitutional_court_justice");
    if (!seatedJustice)
      return errorResponse(403, "Only a seated Justice may deliver a constitutional ruling.");
    const result = await decideTerenaConstitutionalCase(db, {
      caseId: parsed.data.caseId,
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
