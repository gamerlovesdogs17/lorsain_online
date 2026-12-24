import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";
import { requireAuthWithCharacter } from "@/lib/api/requireAuth";
import { checkRateLimit, rateLimitResponse } from "@/lib/api/rateLimit";
import { parseJsonBody } from "@/lib/api/validate";
import { profileBioSchema } from "@/lib/api/schemas/settings";
import { charactersCollection } from "@/lib/db/repositories/characters";

// PATCH /api/profile/bio — Updates the active character's public bio and optional tagline.
// Auth: requireAuthWithCharacter (targets the active character, not an arbitrary one)
// Errors: 400, 401, 403, 404, 429
async function handlePATCH(request: Request) {
  try {
    const auth = await requireAuthWithCharacter();
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const rateLimit = checkRateLimit(`api/profile/bio:${user.userId}`, 30, 60000);
    if (!rateLimit.ok) return rateLimitResponse(rateLimit.retryAfter);

    const parsed = await parseJsonBody(request, profileBioSchema);
    if (!parsed.success) {
      return errorResponse(parsed.status, parsed.error);
    }
    const { bio, profileTagline } = parsed.data;

    const db = await getDb();
    const update: Record<string, unknown> = { bio, updatedAt: new Date() };
    if (profileTagline !== undefined) update.profileTagline = profileTagline;
    const result = await charactersCollection(db).updateOne(
      { _id: user.character._id, userId: new ObjectId(user.userId) },
      { $set: update }
    );

    if (result.matchedCount === 0) {
      return errorResponse(404, "Character not found");
    }

    return NextResponse.json({
      success: true,
      bio,
      ...(profileTagline !== undefined ? { profileTagline } : {}),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const PATCH = withWorldMutationRoute(handlePATCH);
