import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import {
  getFactionPlatform,
  setFactionPlatformPosition,
} from "@lorsain/db/services/faction-platform-authoritative";

type Params = { params: Promise<{ factionId: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { factionId } = await params;
  const platform = await getFactionPlatform(getDb(), factionId);
  return NextResponse.json({
    platform,
    note: "Official caucus platform — organizational only; does not drive electorate simulation.",
  });
}

export async function PUT(request: Request, { params }: Params) {
  const { factionId } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No politician" }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const db = getDb();
  if (typeof body === "object" && body && "positions" in body) {
    const map = (body as { positions: unknown }).positions;
    if (!map || typeof map !== "object") {
      return NextResponse.json({ error: "positions object required" }, { status: 400 });
    }
    const saved: Record<string, number> = {};
    for (const [issueId, raw] of Object.entries(map as Record<string, unknown>)) {
      const position = Number(raw);
      if (!Number.isFinite(position)) continue;
      const result = await setFactionPlatformPosition(db, {
        factionId,
        politicianId: me.id,
        issueId,
        position,
      });
      if (!result.ok) {
        const status = result.error === "not_authorized" ? 403 : 400;
        return NextResponse.json({ error: result.error, issueId }, { status });
      }
      saved[issueId] = result.position;
    }
    return NextResponse.json({ ok: true, positions: saved });
  }

  return NextResponse.json({ error: "positions object required" }, { status: 400 });
}
