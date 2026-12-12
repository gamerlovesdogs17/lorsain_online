import { NextResponse } from "next/server";
import { isNull } from "@lorsain/db/drizzle";
import { parties } from "@lorsain/db/schema";
import { requireAdminRequest, adminFail } from "@/lib/admin-api";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const rows = await getDb()
      .select({
        id: parties.id,
        name: parties.name,
        shortName: parties.shortName,
        colorHex: parties.colorHex,
        description: parties.description,
        logoKey: parties.logoKey,
        bannerKey: parties.bannerKey,
        canonId: parties.canonId,
      })
      .from(parties)
      .where(isNull(parties.dissolvedAt));
    return NextResponse.json({ parties: rows });
  } catch (err) {
    return adminFail(err);
  }
}
