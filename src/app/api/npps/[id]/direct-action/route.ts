import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { requireAuthWithCharacter } from "@/lib/api/requireAuth";
import { parseJsonBody } from "@/lib/api/validate";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { getDb } from "@/lib/mongodb";
import {
  applyNppDirectAction,
  DirectActionBalanceConflictError,
} from "@/lib/npps/commands/directAction";
import { getNppDirectActionView } from "@/lib/npps/queries/directAction";
import {
  offerNppCommitment,
  resolveNppCommitments,
  respondNppCommitment,
  withdrawNppCommitment,
} from "@/lib/npps/commands/interpersonalCommitments";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const bodySchema = z.object({
  action: z.enum([
    "request_endorsement",
    "private_meeting",
    "boost_favorability",
    "boost_influence",
    "reduce_favorability",
    "reduce_influence",
    "offer_commitment",
    "respond_commitment",
    "withdraw_commitment",
    "resolve_commitments",
  ]),
  candidacyId: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .optional(),
  kind: z
    .enum([
      "meeting_followup",
      "policy_consultation",
      "campaign_support",
      "constituency_service",
      "leadership_support",
      "legislative_support",
      "party_organizing",
      "constituency_activity",
    ])
    .optional(),
  commitmentId: z.string().min(1).max(80).optional(),
  accept: z.boolean().optional(),
  terms: z.string().min(1).max(280).optional(),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/npps/[id]/direct-action - Execute the shared player-to-NPP direct-action workflow.
// Auth: requireAuthWithCharacter
// Errors: 400, 401, 404, 409, 429
async function handlePOST(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return errorResponse(400, "Invalid NPP ID");
    }

    const auth = await requireAuthWithCharacter();
    if (!auth.ok) return auth.response;

    const rateLimit = checkRateLimit(`api/npps/[id]/direct-action:${auth.user.userId}`, 60, 60_000);
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);

    const parsed = await parseJsonBody(request, bodySchema);
    if (!parsed.success) {
      return errorResponse(parsed.status, parsed.error);
    }

    const db = await getDb();
    if (parsed.data.action === "offer_commitment") {
      if (!parsed.data.kind || !parsed.data.terms) {
        return errorResponse(400, "Commitment kind and terms are required");
      }
      const offered = await offerNppCommitment(db, {
        nppId: new ObjectId(id),
        characterId: auth.user.character._id,
        kind: parsed.data.kind,
        terms: parsed.data.terms,
      });
      if (!offered.ok) return errorResponse(offered.status, offered.error);
      return NextResponse.json(offered);
    }
    if (parsed.data.action === "respond_commitment") {
      if (!parsed.data.commitmentId || parsed.data.accept === undefined) {
        return errorResponse(400, "Commitment id and response are required");
      }
      const responded = await respondNppCommitment(db, {
        nppId: new ObjectId(id),
        characterId: auth.user.character._id,
        commitmentId: parsed.data.commitmentId,
        accept: parsed.data.accept,
      });
      if (!responded.ok) return errorResponse(responded.status, responded.error);
      return NextResponse.json(responded);
    }
    if (parsed.data.action === "withdraw_commitment") {
      if (!parsed.data.commitmentId) {
        return errorResponse(400, "Commitment id is required");
      }
      const withdrawn = await withdrawNppCommitment(db, {
        nppId: new ObjectId(id),
        characterId: auth.user.character._id,
        commitmentId: parsed.data.commitmentId,
      });
      if (!withdrawn.ok) return errorResponse(withdrawn.status, withdrawn.error);
      return NextResponse.json(withdrawn);
    }
    if (parsed.data.action === "resolve_commitments") {
      const resolved = await resolveNppCommitments(db, {
        nppId: new ObjectId(id),
        characterId: auth.user.character._id,
      });
      if (!resolved.ok) return errorResponse(resolved.status, resolved.error);
      return NextResponse.json(resolved);
    }
    const result = await applyNppDirectAction(db, {
      nppId: new ObjectId(id),
      characterId: auth.user.character._id,
      actorParty: auth.user.character.party,
      action: parsed.data.action,
      candidacyId: parsed.data.candidacyId,
    });

    if (result.error !== undefined) {
      return errorResponse(result.status, result.error, {
        extra: { ...(result.failure ? { failure: result.failure } : {}) },
      });
    }

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof DirectActionBalanceConflictError) {
      return errorResponse(409, error.message);
    }
    return handleRouteError(error);
  }
}

// GET /api/npps/[id]/direct-action - Return the shared NPP interaction menu payload.
// Auth: requireAuthWithCharacter
// Errors: 400, 401, 404
export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return errorResponse(400, "Invalid NPP ID");
    }

    const auth = await requireAuthWithCharacter();
    if (!auth.ok) return auth.response;

    const db = await getDb();
    const result = await getNppDirectActionView(db, {
      characterId: auth.user.character._id,
      nppId: new ObjectId(id),
    });
    if (result.error !== undefined) {
      return errorResponse(result.status, result.error);
    }

    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
