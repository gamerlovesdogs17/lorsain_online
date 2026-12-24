import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { requireAuthWithCharacter } from "@/lib/api/requireAuth";
import { parseJsonBody } from "@/lib/api/validate";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { findPartyBySequentialId } from "@/lib/db/partyLookup";
import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { loadPartyPolitics } from "@/lib/countries/ter/politics/partyPolitics";
import { mergePlatformUpdate, platformAxisVector } from "@/lib/countries/ter/politics/rules";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const platformSchema = z.object({
  positions: z.record(z.string(), z.number().finite().min(-1).max(1)),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string; id: string }> }
) {
  try {
    const { code, id } = await params;
    const countryId = code.toUpperCase() as CountryId;
    if (!isTerenaCountry(countryId))
      return errorResponse(404, "Platform politics is only available for Terena");
    if (!COUNTRY_CONFIGS[countryId]) return errorResponse(400, "Invalid country code");
    const db = await getDb();
    const party = await findPartyBySequentialId(db, id, countryId);
    if (!party) return errorResponse(404, "Party not found");
    const viewer = await getAuthUserWithCharacter().catch(() => null);
    const snapshot = await loadPartyPolitics(db, party, viewer?.character?._id.toString() ?? null);
    return NextResponse.json(snapshot, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleRouteError(error);
  }
}

async function handlePATCH(
  request: Request,
  { params }: { params: Promise<{ code: string; id: string }> }
) {
  try {
    const { code, id } = await params;
    const countryId = code.toUpperCase() as CountryId;
    if (!isTerenaCountry(countryId))
      return errorResponse(404, "Platform politics is only available for Terena");
    if (!COUNTRY_CONFIGS[countryId]) return errorResponse(400, "Invalid country code");
    const auth = await requireAuthWithCharacter();
    if (!auth.ok) return auth.response;
    const parsed = await parseJsonBody(request, platformSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const party = await findPartyBySequentialId(db, id, countryId);
    if (!party) return errorResponse(404, "Party not found");
    const isChair = party.chairId?.equals(auth.user.character._id) ?? false;
    const isActingChair =
      !party.chairId && (party.viceChairId?.equals(auth.user.character._id) ?? false);
    if (!isChair && !isActingChair && !auth.user.isAdmin) {
      return errorResponse(403, "Only the party chair may edit the party platform.");
    }
    const current = party.issuePositions ?? {};
    const merged = mergePlatformUpdate(parsed.data.positions, current);
    if (!merged.ok || !merged.positions) {
      return errorResponse(400, merged.error ?? "Invalid platform positions", {
        extra: merged.issueId ? { issueId: merged.issueId } : undefined,
      });
    }
    const axis = platformAxisVector(merged.positions);
    const now = new Date();
    await politicalPartiesCollection(db).updateOne(
      { _id: party._id },
      {
        $set: {
          issuePositions: merged.positions,
          platformUpdatedAt: now,
          platformUpdatedByCharacterId: auth.user.character._id,
          platformUpdatedByNppId: null,
          platformRevision: (party.platformRevision ?? 0) + 1,
          economicPosition: Math.max(-5, Math.min(5, Math.round(axis.economic))),
          socialPosition: Math.max(-5, Math.min(5, Math.round(axis.social))),
          updatedAt: now,
        },
      }
    );
    const updated = {
      ...party,
      issuePositions: merged.positions,
      platformUpdatedAt: now,
      platformUpdatedByCharacterId: auth.user.character._id,
      platformUpdatedByNppId: null,
      platformRevision: (party.platformRevision ?? 0) + 1,
      economicPosition: Math.max(-5, Math.min(5, Math.round(axis.economic))),
      socialPosition: Math.max(-5, Math.min(5, Math.round(axis.social))),
      updatedAt: now,
    };
    const snapshot = await loadPartyPolitics(db, updated, auth.user.character._id.toString());
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleRouteError(error);
  }
}

export const runtime = "nodejs";

export const PATCH = withWorldMutationRoute(handlePATCH);
