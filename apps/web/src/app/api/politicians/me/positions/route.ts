import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import {
  clearPoliticianPosition,
  getPoliticianPositions,
  setPoliticianPosition,
} from "@lorsain/db/services/opinion-authoritative";

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const pol = await getOwnedPolitician(account.id);
  if (!pol) return NextResponse.json({ error: "No politician" }, { status: 403 });
  const positions = await getPoliticianPositions(getDb(), pol.id);
  return NextResponse.json({ politicianId: pol.id, positions });
}

export async function PUT(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const pol = await getOwnedPolitician(account.id);
  if (!pol) return NextResponse.json({ error: "No politician" }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const db = getDb();
  const isInitialSet =
    typeof body === "object" &&
    body != null &&
    "isInitialSet" in body &&
    (body as { isInitialSet?: unknown }).isInitialSet === true;

  // Batch save: { positions: { ISS_*: number | null } } — null clears (unset)
  if (typeof body === "object" && body && "positions" in body) {
    const map = (body as { positions: unknown }).positions;
    if (!map || typeof map !== "object") {
      return NextResponse.json({ error: "positions object required" }, { status: 400 });
    }
    const saved: Record<string, number | null> = {};
    for (const [issueId, raw] of Object.entries(map as Record<string, unknown>)) {
      if (raw === null) {
        const result = await clearPoliticianPosition(db, pol.id, issueId, { isInitialSet });
        if (!result.ok) return NextResponse.json({ error: result.error, issueId }, { status: 400 });
        saved[issueId] = null;
        continue;
      }
      const positionRaw = Number(raw);
      if (!Number.isFinite(positionRaw)) continue;
      const result = await setPoliticianPosition(db, pol.id, issueId, positionRaw, undefined, {
        isInitialSet,
      });
      if (!result.ok) return NextResponse.json({ error: result.error, issueId }, { status: 400 });
      saved[issueId] = result.position;
    }
    return NextResponse.json({ ok: true, positions: saved });
  }

  const issueId =
    typeof body === "object" && body && "issueId" in body
      ? String((body as { issueId: unknown }).issueId)
      : "";
  if (!issueId) {
    return NextResponse.json({ error: "issueId required" }, { status: 400 });
  }

  // Explicit clear: { issueId, position: null } or { issueId, clear: true }
  const clear =
    (typeof body === "object" &&
      body &&
      "position" in body &&
      (body as { position: unknown }).position === null) ||
    (typeof body === "object" && body && "clear" in body && (body as { clear: unknown }).clear === true);

  if (clear) {
    const result = await clearPoliticianPosition(db, pol.id, issueId, { isInitialSet });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, position: null });
  }

  const positionRaw =
    typeof body === "object" && body && "position" in body
      ? Number((body as { position: unknown }).position)
      : NaN;
  if (!Number.isFinite(positionRaw)) {
    return NextResponse.json({ error: "issueId and position required" }, { status: 400 });
  }
  const result = await setPoliticianPosition(db, pol.id, issueId, positionRaw, undefined, {
    isInitialSet,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, position: result.position });
}
