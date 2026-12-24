/**
 * GET  /api/country/ter/assembly/committees - public committee directory and records.
 * POST /api/country/ter/assembly/committees - member review, chair ballot, oversight action.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { parseJsonBody } from "@/lib/api/validate";
import { getAuthUser } from "@/lib/auth";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { readTerenaCommittees } from "@/lib/countries/ter/legislature/committees/read";
import {
  answerCommitteeOversightQuestion,
  askCommitteeOversightQuestion,
  castCommitteeChairBallot,
  nominateForCommitteeChair,
  submitCommitteeBillReview,
} from "@/lib/countries/ter/legislature/committees/host";
import {
  appointCommitteeMember,
  declineCommitteeAssignmentRequest,
  removeCommitteeMember,
  requestCommitteeAssignment,
} from "@/lib/countries/ter/legislature/committees/assignments";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const recommendationSchema = z.enum([
  "recommend_pass",
  "recommend_amend",
  "recommend_reject",
  "no_recommendation",
]);

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("nominate"), committeeId: z.string().min(1) }),
  z.object({
    action: z.literal("vote_chair"),
    committeeId: z.string().min(1),
    candidateId: z.string().min(1),
  }),
  z.object({
    action: z.literal("review"),
    committeeId: z.string().min(1),
    billId: z.string().min(1),
    recommendation: recommendationSchema,
    note: z.string().max(600).optional(),
    amendmentTitle: z.string().max(120).optional(),
    amendmentText: z.string().max(4000).optional(),
  }),
  z.object({
    action: z.literal("question"),
    committeeId: z.string().min(1),
    question: z.string().max(500),
    targetOffice: z.string().max(80).optional(),
  }),
  z.object({
    action: z.literal("answer"),
    committeeId: z.string().min(1),
    questionId: z.string().min(1),
    answer: z.string().max(1000),
  }),
  z.object({
    action: z.literal("appoint_member"),
    committeeId: z.string().min(1),
    memberId: z.string().min(1),
  }),
  z.object({
    action: z.literal("remove_member"),
    committeeId: z.string().min(1),
    memberId: z.string().min(1),
  }),
  z.object({
    action: z.literal("request_assignment"),
    committeeId: z.string().min(1),
  }),
  z.object({
    action: z.literal("decline_request"),
    committeeId: z.string().min(1),
    requestId: z.string().min(1),
  }),
]);

export async function GET() {
  try {
    const db = await getDb();
    const [authUser, gameState] = await Promise.all([
      getAuthUser().catch(() => null),
      getGameState(db),
    ]);
    const character = authUser
      ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
      : null;
    const model = await readTerenaCommittees(db, {
      currentTurn: gameState?.currentTurn ?? 0,
      viewerCharacterId: character && isTerenaCountryId(character.countryId) ? character._id : null,
    });
    return NextResponse.json(model);
  } catch (error) {
    return handleRouteError(error);
  }
}

async function handlePOST(request: Request) {
  try {
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(
      `api/country/ter/assembly/committees:${auth.user.userId}`,
      40,
      60000
    );
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, actionSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const [character, gameState] = await Promise.all([
      getCharacterByUserId(db, auth.user.userId),
      getGameState(db),
    ]);
    if (!character || !isTerenaCountryId(character.countryId)) {
      return errorResponse(403, "Only a Terena character may take part in Assembly committees");
    }
    const now = new Date();
    const currentTurn = gameState?.currentTurn ?? 0;
    const input = parsed.data;
    if (input.action === "nominate") {
      const result = await nominateForCommitteeChair(db, {
        committeeId: input.committeeId,
        characterId: character._id,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (input.action === "appoint_member") {
      const result = await appointCommitteeMember(db, {
        committeeId: input.committeeId,
        actorCharacterId: character._id,
        memberId: input.memberId,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (input.action === "remove_member") {
      const result = await removeCommitteeMember(db, {
        committeeId: input.committeeId,
        actorCharacterId: character._id,
        memberId: input.memberId,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (input.action === "request_assignment") {
      const result = await requestCommitteeAssignment(db, {
        committeeId: input.committeeId,
        characterId: character._id,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (input.action === "decline_request") {
      const result = await declineCommitteeAssignmentRequest(db, {
        committeeId: input.committeeId,
        requestId: input.requestId,
        actorCharacterId: character._id,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (input.action === "vote_chair") {
      const result = await castCommitteeChairBallot(db, {
        committeeId: input.committeeId,
        characterId: character._id,
        candidateId: input.candidateId,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (input.action === "review") {
      const result = await submitCommitteeBillReview(db, {
        committeeId: input.committeeId,
        characterId: character._id,
        billId: input.billId,
        recommendation: input.recommendation,
        note: input.note,
        amendmentTitle: input.amendmentTitle,
        amendmentText: input.amendmentText,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    if (input.action === "question") {
      const result = await askCommitteeOversightQuestion(db, {
        committeeId: input.committeeId,
        characterId: character._id,
        question: input.question,
        targetOffice: input.targetOffice,
        now,
        currentTurn,
      });
      return NextResponse.json(result.body, { status: result.status });
    }
    const result = await answerCommitteeOversightQuestion(db, {
      committeeId: input.committeeId,
      characterId: character._id,
      questionId: input.questionId,
      answer: input.answer,
      now,
      currentTurn,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
