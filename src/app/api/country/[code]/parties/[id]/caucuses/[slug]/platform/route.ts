import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { requireAuthWithCharacter } from "@/lib/api/requireAuth";
import { parseJsonBody } from "@/lib/api/validate";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { findPartyBySequentialId } from "@/lib/db/partyLookup";
import { findCaucusBySlug } from "@/lib/db/caucusLookup";
import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import {
  canonicalFactionPlatform,
  mergePlatformUpdate,
  platformAxisVector,
} from "@/lib/countries/ter/politics/rules";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const platformSchema = z.object({
  positions: z.record(z.string(), z.number().finite().min(-1).max(1)),
});

async function handlePATCH(
  request: Request,
  { params }: { params: Promise<{ code: string; id: string; slug: string }> }
) {
  try {
    const { code, id, slug } = await params;
    const countryId = code.toUpperCase() as CountryId;
    if (!isTerenaCountry(countryId))
      return errorResponse(404, "Faction platforms are only available for Terena");
    if (!COUNTRY_CONFIGS[countryId]) return errorResponse(400, "Invalid country code");
    const auth = await requireAuthWithCharacter();
    if (!auth.ok) return auth.response;
    const parsed = await parseJsonBody(request, platformSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const party = await findPartyBySequentialId(db, id, countryId);
    if (!party) return errorResponse(404, "Party not found");
    const resolved = await findCaucusBySlug(db, countryId, String(party.sequentialId), slug);
    if (!resolved) return errorResponse(404, "Faction not found");
    const { caucus } = resolved;
    const isFactionChair = caucus.chairId?.equals(auth.user.character._id) ?? false;
    const isPartyChair = party.chairId?.equals(auth.user.character._id) ?? false;
    const isActingPartyChair =
      !party.chairId && (party.viceChairId?.equals(auth.user.character._id) ?? false);
    if (!isFactionChair && !isPartyChair && !isActingPartyChair && !auth.user.isAdmin) {
      return errorResponse(
        403,
        "Only the faction chair or the party chair may edit this faction platform."
      );
    }
    const current =
      caucus.issuePositions ??
      (caucus.canonicalId
        ? canonicalFactionPlatform(caucus.canonicalId)
        : (party.issuePositions ?? {}));
    const merged = mergePlatformUpdate(parsed.data.positions, current);
    if (!merged.ok || !merged.positions) {
      return errorResponse(400, merged.error ?? "Invalid platform positions", {
        extra: merged.issueId ? { issueId: merged.issueId } : undefined,
      });
    }
    const axis = platformAxisVector(merged.positions);
    const now = new Date();
    await caucusesCollection(db).updateOne(
      { _id: caucus._id },
      {
        $set: {
          issuePositions: merged.positions,
          platformUpdatedAt: now,
          platformUpdatedByCharacterId: auth.user.character._id,
          platformUpdatedByNppId: null,
          platformRevision: (caucus.platformRevision ?? 0) + 1,
          ideology: {
            economic: Math.max(-5, Math.min(5, Math.round(axis.economic))),
            social: Math.max(-5, Math.min(5, Math.round(axis.social))),
          },
          updatedAt: now,
        },
      }
    );
    const updated = await caucusesCollection(db).findOne({ _id: caucus._id });
    return NextResponse.json({
      id: String(caucus._id),
      slug: updated?.slug ?? caucus.slug,
      positions: merged.positions,
      platformUpdatedAt: now.toISOString(),
      platformRevision: (caucus.platformRevision ?? 0) + 1,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const runtime = "nodejs";

export const PATCH = withWorldMutationRoute(handlePATCH);
