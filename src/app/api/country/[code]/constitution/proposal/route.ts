import { NextResponse } from "next/server";
import { z } from "zod";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { parseJsonBody } from "@/lib/api/validate";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { getDb } from "@/lib/mongodb";
import { getGameState } from "@/lib/gameState";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { loadRuntimeCountryOffices } from "@/lib/countries/runtimeOffices";
import { checkLegislationFreeze } from "@/lib/api/parliamentaryFreeze";
import {
  loadRussianConstitutionalDecisions,
  openRussianConstitutionalProposal,
  RussianConstitutionalDecisionConflict,
} from "@/lib/countries/ru/constitutionalProposals";
import {
  loadRussianCouncilFormationDecisions,
  openRussianCouncilFormationProposal,
} from "@/lib/countries/ru/councilFormationProposals";
import {
  loadRussianDuma1995Decisions,
  openRussianDuma1995Proposal,
} from "@/lib/countries/ru/dumaElectoralProposals1995";
import { countryHasFeature } from "@/lib/countries/rules/countryFeatures";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import {
  castTerenaConstitutionalAssemblyVote,
  castTerenaProvincialRatification,
  getTerenaConstitutionalReadModel,
  proposeTerenaConstitutionalAmendment,
  resolveTerenaConstitutionalAssemblyBallot,
} from "@/lib/countries/ter/constitutionalAmendments";
import { terenaCivilDateAtTurn } from "@/lib/countries/ter/rules/presidentialElection";
import type { Document } from "mongodb";
const bodySchema = z
  .object({
    kind: z.enum([
      "presidency",
      "federalAssembly",
      "regionalHeads",
      "regionalDelegates",
      "law1995",
    ]),
  })
  .strict();
const terenaBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("propose"),
    subjectId: z.string().min(1).max(80),
    alternativeId: z.string().min(1).max(80),
  }),
  z.object({
    action: z.literal("assembly_vote"),
    proposalId: z.string().min(6).max(64),
    vote: z.enum(["for", "against", "abstain"]),
  }),
  z.object({
    action: z.literal("resolve_assembly"),
    proposalId: z.string().min(6).max(64),
  }),
  z.object({
    action: z.literal("provincial_ratify"),
    proposalId: z.string().min(6).max(64),
    provinceId: z.string().min(1).max(8),
    approve: z.boolean(),
  }),
]);
type RouteContext = { params: Promise<{ code: string }> };

async function handleTerenaConstitutionalPost(
  request: Request,
  auth: { user: { userId: string; isAdmin?: boolean } }
) {
  const parsed = await parseJsonBody(request, terenaBodySchema);
  if (!parsed.success) return errorResponse(parsed.status, parsed.error);
  const db = await getDb();
  const game = await getGameState(db);
  const turn = game?.currentTurn ?? 1;
  const date = terenaCivilDateAtTurn(turn, 2028);
  const character = await getCharacterByUserId(db, auth.user.userId);
  const characterKey = character ? `character:${character._id}` : null;

  if (parsed.data.action === "propose") {
    if (!characterKey)
      return errorResponse(403, "A sitting Assembly member must propose amendments");
    const result = await proposeTerenaConstitutionalAmendment(db, {
      sponsorKey: characterKey,
      subjectId: parsed.data.subjectId,
      alternativeId: parsed.data.alternativeId,
      turn,
    });
    if (!result.ok) return errorResponse(400, result.error);
    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (parsed.data.action === "assembly_vote") {
    if (!characterKey) return errorResponse(403, "A sitting Assembly member must vote");
    const result = await castTerenaConstitutionalAssemblyVote(db, {
      proposalId: parsed.data.proposalId,
      voterKey: characterKey,
      vote: parsed.data.vote,
      turn,
    });
    if (!result.ok) return errorResponse(400, result.error);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (parsed.data.action === "resolve_assembly") {
    const result = await resolveTerenaConstitutionalAssemblyBallot(db, {
      proposalId: parsed.data.proposalId,
      turn,
      date,
    });
    if (!result.ok) return errorResponse(400, result.error);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (auth.user.isAdmin !== true) {
    return errorResponse(403, "Provincial ratification needs an approved administrative actor");
  }
  const result = await castTerenaProvincialRatification(db, {
    proposalId: parsed.data.proposalId,
    provinceId: parsed.data.provinceId,
    approve: parsed.data.approve,
    turn,
    date,
  });
  if (!result.ok) return errorResponse(400, result.error);
  return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const code = (await params).code.toUpperCase();
    if (countryHasFeature("terApi", code)) {
      const auth = await requireBasicAuth();
      if (!auth.ok) return auth.response;
      const db = await getDb();
      return NextResponse.json(await getTerenaConstitutionalReadModel(db), {
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    if (!countryHasFeature("ruApi", code))
      return errorResponse(404, "No Russian constitutional decision here");
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const db = await getDb();
    const game = await getGameState(db);
    if (!game) return NextResponse.json({ decisions: [] });
    return NextResponse.json(
      {
        decisions: [
          ...(await loadRussianConstitutionalDecisions(db, game, game.currentTurn ?? 1)),
          ...(await loadRussianCouncilFormationDecisions(db, game, game.currentTurn ?? 1)),
          ...(await loadRussianDuma1995Decisions(db, game, game.currentTurn ?? 1)),
        ],
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
export async function POST(request: Request, { params }: RouteContext) {
  try {
    const code = (await params).code.toUpperCase();
    if (!countryHasFeature("ruApi", code) && !countryHasFeature("terApi", code))
      return errorResponse(404, "No Russian constitutional decision here");
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    if (countryHasFeature("terApi", code)) {
      return await handleTerenaConstitutionalPost(request, auth);
    }
    const limit = checkRateLimit(`ru-constitution:${auth.user.userId}`, 5, 60_000);
    if (!limit.ok) return rateLimitResponse(limit.retryAfter);
    const parsed = await parseJsonBody(request, bodySchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const game = await getGameState(db);
    if (game?.preset !== "1991-default")
      return errorResponse(409, "No constitutional decision in this era");
    const offices = await loadRuntimeCountryOffices(db, "RU", game.preset);
    const character = await getCharacterByUserId(db, auth.user.userId);
    const official = character
      ? await electedOfficialsCollection<Document>(db).findOne(
          {
            characterId: character._id,
            countryId: "RU",
            officeType: { $in: offices.jointSittingOfficeTypes },
          },
          { projection: { _id: 1, party: 1 } }
        )
      : null;
    if (!official && auth.user.isAdmin !== true)
      return errorResponse(403, "A seated Russian legislator must open this decision");
    const freeze = await checkLegislationFreeze("RU");
    if (!freeze.ok) return freeze.response;
    const input = {
      db,
      game,
      turn: game.currentTurn ?? 1,
      now: new Date(),
      sponsor: official && character ? character : null,
      sponsorParty: typeof official?.party === "string" ? official.party : undefined,
    };
    const proposal =
      parsed.data.kind === "regionalHeads" || parsed.data.kind === "regionalDelegates"
        ? await openRussianCouncilFormationProposal({ ...input, mode: parsed.data.kind })
        : parsed.data.kind === "law1995"
          ? await openRussianDuma1995Proposal(input)
          : await openRussianConstitutionalProposal({ ...input, kind: parsed.data.kind });
    return NextResponse.json(
      {
        billId: proposal.billId.toHexString(),
        revision: proposal.revision,
        status: proposal.status,
      },
      { status: 201, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    if (error instanceof RussianConstitutionalDecisionConflict)
      return errorResponse(409, error.message);
    return handleRouteError(error);
  }
}
