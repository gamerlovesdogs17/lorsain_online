import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { handleRouteError } from "@/lib/api/errors";
import { electionsCollection } from "@/lib/db/repositories/elections";

/**
 * GET - Returns the active presidential election ID + seatId for direct links.
 * With `?country=XX`, the lookup is scoped to that country. Without it, the
 * world's active or upcoming presidential contest is returned, so a single
 * country world does not fall back to a United States query.
 */
// GET /api/elections/active-president?country=XX - active presidential election or null.
// Auth: public
// Errors: none
export async function GET(request: Request) {
  try {
    const country = new URL(request.url).searchParams.get("country")?.trim().toUpperCase();
    const db = await getDb();
    const election = await electionsCollection(db).findOne(
      {
        electionType: { $in: ["president", "special_president"] },
        ...(country ? { state: country } : {}),
        status: { $in: ["active", "upcoming"] },
      },
      { projection: { _id: 1, seatId: 1 }, sort: { cycle: -1, _id: -1 } }
    );

    return NextResponse.json(
      election
        ? { id: election._id.toString(), seatId: election.seatId ?? null }
        : { id: null, seatId: null },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300, no-transform",
        },
      }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
