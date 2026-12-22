import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { handleRouteError } from "@/lib/api/errors";
import { loadCivilSocietyDirectory } from "@/lib/civilSociety/views";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    const auth = await getAuthUser().catch(() => null);
    const character = auth ? await getCharacterByUserId(db, auth.userId) : null;
    const view = await loadCivilSocietyDirectory(db, character);
    return NextResponse.json({ success: true, ...view });
  } catch (error) {
    return handleRouteError(error);
  }
}
