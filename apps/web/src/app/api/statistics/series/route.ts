import { NextResponse } from "next/server";
import {
  listStatisticGeographies,
  statisticsSeries,
} from "@lorsain/db/services/statistics-authoritative";
import { getDb } from "@/lib/db";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const geographyLevel = url.searchParams.get("geographyLevel") ?? "national";
    const geographyId = url.searchParams.get("geographyId") ?? "TER";
    const indicators = url.searchParams.get("indicators")?.split(",").filter(Boolean);
    const limit = Number(url.searchParams.get("limit") ?? "120");
    const db = getDb();
    const [series, geographies] = await Promise.all([
      statisticsSeries(db, { geographyLevel, geographyId, indicators, limit }),
      listStatisticGeographies(db),
    ]);
    return NextResponse.json({ ...series, geographies });
  } catch (err) {
    console.error("statistics series failed", err);
    return NextResponse.json(
      { series: {}, geographies: [], error: "unavailable" },
      { status: 200 },
    );
  }
}
