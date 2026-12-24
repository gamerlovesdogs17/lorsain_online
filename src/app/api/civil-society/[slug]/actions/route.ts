import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { parseJsonBody } from "@/lib/api/validate";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import {
  assumeOrganizationLeadership,
  claimLeaderTitle,
  contributeToOrganization,
  corporateContributeToOrganization,
  createCivicEvent,
  joinCivilSocietyOrganization,
  leaveCivilSocietyOrganization,
  publishOrganizationEditorial,
  recordBillAdvocacy,
  recordCandidateEndorsement,
  recordMeeting,
  recordPolicyCommitment,
  rsvpCivicEvent,
  type CivilSocietyCommandResult,
} from "@/lib/civilSociety/commands";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join") }),
  z.object({ action: z.literal("leave") }),
  z.object({
    action: z.literal("contribute"),
    amount: z.number().finite().min(100).max(25_000_000),
  }),
  z.object({
    action: z.literal("corporate_contribute"),
    corporationId: z.string().min(1),
    amount: z.number().finite().min(1_000).max(10_000_000),
  }),
  z.object({ action: z.literal("assume_leadership") }),
  z.object({
    action: z.literal("create_event"),
    kind: z.enum(["petition", "campaign", "protest", "demonstration", "meeting"]),
    title: z.string().trim().min(5).max(140),
    description: z.string().trim().max(900).optional().default(""),
    issueId: z.string().max(40).optional(),
    regionIds: z.array(z.string().trim().min(1).max(12)).max(6).optional(),
    durationTurns: z.number().int().min(1).max(8).optional(),
    paidPromotion: z.boolean().optional(),
  }),
  z.object({ action: z.literal("rsvp_event"), eventId: z.string().min(1) }),
  z.object({ action: z.literal("bill_advocacy"), billId: z.string().min(1) }),
  z.object({
    action: z.literal("meeting"),
    targetKind: z.enum(["character", "npp"]),
    targetId: z.string().min(1),
    issueId: z.string().max(40).optional(),
    note: z.string().trim().max(400).optional(),
  }),
  z.object({
    action: z.literal("endorsement"),
    targetKind: z.enum(["character", "npp"]),
    targetId: z.string().min(1),
    stance: z.enum(["support", "oppose"]),
    note: z.string().trim().max(400).optional(),
  }),
  z.object({
    action: z.literal("policy_commitment"),
    targetId: z.string().max(64).optional(),
    targetName: z.string().trim().min(2).max(120),
    issueId: z.string().max(40).optional(),
    conditions: z.string().trim().min(10).max(500),
  }),
  z.object({
    action: z.literal("editorial"),
    title: z.string().trim().min(5).max(140),
    body: z.string().trim().min(40).max(1400),
    billId: z.string().max(64).optional(),
  }),
  z.object({ action: z.literal("set_leader_title"), title: z.string().trim().min(3).max(60) }),
]);

interface RouteParams {
  params: Promise<{ slug: string }>;
}

async function handlePOST(request: Request, { params }: RouteParams) {
  try {
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(`api/civil-society/actions:${auth.user.userId}`, 40, 60_000);
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, actionSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const { slug } = await params;
    const db = await getDb();
    const character = await getCharacterByUserId(db, auth.user.userId);
    if (!character) return errorResponse(404, "Character not found");

    const body = parsed.data;
    let result: CivilSocietyCommandResult;
    switch (body.action) {
      case "join":
        result = await joinCivilSocietyOrganization(db, character, slug);
        break;
      case "leave":
        result = await leaveCivilSocietyOrganization(db, character, slug);
        break;
      case "contribute":
        result = await contributeToOrganization(db, character, slug, body.amount);
        break;
      case "corporate_contribute":
        result = await corporateContributeToOrganization(
          db,
          character,
          slug,
          body.corporationId,
          body.amount
        );
        break;
      case "assume_leadership":
        result = await assumeOrganizationLeadership(db, character, slug);
        break;
      case "create_event":
        result = await createCivicEvent(db, character, slug, {
          kind: body.kind,
          title: body.title,
          description: body.description,
          issueId: body.issueId,
          regionIds: body.regionIds,
          durationTurns: body.durationTurns,
          paidPromotion: body.paidPromotion,
        });
        break;
      case "rsvp_event":
        result = await rsvpCivicEvent(db, character, body.eventId);
        break;
      case "bill_advocacy":
        result = await recordBillAdvocacy(db, character, slug, body.billId);
        break;
      case "meeting":
        result = await recordMeeting(db, character, slug, {
          targetKind: body.targetKind,
          targetId: body.targetId,
          issueId: body.issueId,
          note: body.note,
        });
        break;
      case "endorsement":
        result = await recordCandidateEndorsement(db, character, slug, {
          targetKind: body.targetKind,
          targetId: body.targetId,
          stance: body.stance,
          note: body.note,
        });
        break;
      case "policy_commitment":
        result = await recordPolicyCommitment(db, character, slug, {
          targetId: body.targetId,
          targetName: body.targetName,
          issueId: body.issueId,
          conditions: body.conditions,
        });
        break;
      case "editorial":
        result = await publishOrganizationEditorial(db, character, slug, {
          title: body.title,
          body: body.body,
          billId: body.billId,
        });
        break;
      case "set_leader_title":
        result = await claimLeaderTitle(db, character, slug, body.title);
        break;
    }
    if (!result.ok) return errorResponse(result.status, result.error);
    const { ok: _ok, status: _status, ...payload } = result;
    return NextResponse.json({ success: true, ...payload });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
