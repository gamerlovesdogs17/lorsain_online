import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import {
  listPartyPlatform,
  setPartyPlatformPosition,
} from "@lorsain/db/services/party-platform-authoritative";

type Params = { params: Promise<{ partyId: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { partyId } = await params;
  const platform = await listPartyPlatform(getDb(), partyId);
  return NextResponse.json({ platform });
}

export async function PUT(request: Request, { params }: Params) {
  const { partyId } = await params;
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
      const result = await setPartyPlatformPosition(db, {
        partyId,
        politicianId: me.id,
        issueId,
        position,
        summary: null,
      });
      if (!result.ok) return NextResponse.json({ error: result.error, issueId }, { status: 403 });
      saved[issueId] = result.position;
    }
    return NextResponse.json({ ok: true, positions: saved });
  }

  const issueId =
    typeof body === "object" && body && "issueId" in body
      ? String((body as { issueId: unknown }).issueId)
      : "";
  const position =
    typeof body === "object" && body && "position" in body
      ? Number((body as { position: unknown }).position)
      : NaN;
  const summary =
    typeof body === "object" && body && "summary" in body
      ? String((body as { summary: unknown }).summary ?? "")
      : undefined;
  if (!issueId || !Number.isFinite(position)) {
    return NextResponse.json({ error: "issueId and position required" }, { status: 400 });
  }

  const result = await setPartyPlatformPosition(db, {
    partyId,
    politicianId: me.id,
    issueId,
    position,
    summary: summary || null,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 403 });
  return NextResponse.json({ ok: true, position: result.position });
}
