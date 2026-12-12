import { NextResponse } from "next/server";
import { sql } from "@lorsain/db/drizzle";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Lightweight health check for Render.
 * Does not expose secrets, schema details, or internal diagnostics.
 */
export async function GET() {
  const started = Date.now();
  try {
    const db = getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json(
      {
        ok: true,
        service: "lorsain-web",
        db: "up",
        ms: Date.now() - started,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { ok: false, service: "lorsain-web", db: "down" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
