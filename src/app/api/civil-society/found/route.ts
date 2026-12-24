import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { parseJsonBody } from "@/lib/api/validate";
import { requireBasicAuth } from "@/lib/api/requireAuth";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { foundCivilSocietyOrganization } from "@/lib/civilSociety/commands";
import { CIVIL_SOCIETY_CATEGORIES } from "@/lib/db/types/civilSociety";
import { CANONICAL_ISSUE_IDS } from "@/lib/civilSociety/canonical";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const foundSchema = z.object({
  name: z.string().trim().min(4).max(80),
  category: z.enum(CIVIL_SOCIETY_CATEGORIES).refine((value) => value !== "union", {
    message: "Industry unions are founded through the native union pages.",
  }),
  description: z.string().trim().max(420).optional().default(""),
  constituencyLabel: z.string().trim().max(120).optional(),
  issueIds: z.array(z.enum(CANONICAL_ISSUE_IDS)).min(1).max(4),
  directions: z.record(z.string(), z.number().min(-1).max(1)).optional(),
  regionIds: z.array(z.string().trim().min(1).max(12)).max(8).optional(),
});

async function handlePOST(request: Request) {
  try {
    const auth = await requireBasicAuth();
    if (!auth.ok) return auth.response;
    const rateLimit = checkRateLimit(`api/civil-society/found:${auth.user.userId}`, 5, 60_000);
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);
    const parsed = await parseJsonBody(request, foundSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const character = await getCharacterByUserId(db, auth.user.userId);
    if (!character) return errorResponse(404, "Character not found");
    const result = await foundCivilSocietyOrganization(db, character, parsed.data);
    if (!result.ok) return errorResponse(result.status, result.error);
    const { ok: _ok, status, ...payload } = result;
    return NextResponse.json({ success: true, ...payload }, { status: status ?? 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
