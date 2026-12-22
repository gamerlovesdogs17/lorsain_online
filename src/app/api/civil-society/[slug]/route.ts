import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { loadCivilSocietyOrganizationProfile } from "@/lib/civilSociety/views";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const { slug } = await params;
    const db = await getDb();
    const auth = await getAuthUser().catch(() => null);
    const character = auth ? await getCharacterByUserId(db, auth.userId) : null;
    const view = await loadCivilSocietyOrganizationProfile(db, slug, character);
    if (!view) return errorResponse(404, "Organization not found");
    return NextResponse.json({ success: true, ...view });
  } catch (error) {
    return handleRouteError(error);
  }
}
