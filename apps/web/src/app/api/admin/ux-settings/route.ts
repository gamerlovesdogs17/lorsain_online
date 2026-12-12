import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdminPasswordConfirm, requireAdminRequest, adminFail } from "@/lib/admin-api";
import { readMeta, updateWorldMetadata } from "@lorsain/db/services/world-metadata";
import { worldState } from "@lorsain/db/schema";

type UxSettings = {
  portraitPublishMode: "require_approval" | "publish_immediate";
  relocationPenaltyEnabled: boolean;
  /** Bounded haircut 0.05–0.25 when enabled. */
  relocationPenaltyStrength: number;
  /**
   * Artificial costs for changing personal issue positions.
   * Missing metadata → disabled. Natural voter alignment still applies.
   */
  personalIdeologyChangePenaltyEnabled: boolean;
  /**
   * Artificial costs for changing official party platforms.
   * Missing metadata → disabled.
   */
  partyPlatformChangePenaltyEnabled: boolean;
};

function clampStrength(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0.12;
  return Math.min(0.25, Math.max(0.05, Math.round(n * 100) / 100));
}

function fromMeta(meta: Record<string, unknown>): UxSettings {
  const mode = meta.portraitPublishMode;
  return {
    portraitPublishMode: mode === "publish_immediate" ? "publish_immediate" : "require_approval",
    relocationPenaltyEnabled: meta.relocationPenaltyEnabled === true,
    relocationPenaltyStrength: clampStrength(meta.relocationPenaltyStrength),
    // Explicit true only — missing/legacy DBs default to disabled
    personalIdeologyChangePenaltyEnabled: meta.personalIdeologyChangePenaltyEnabled === true,
    partyPlatformChangePenaltyEnabled: meta.partyPlatformChangePenaltyEnabled === true,
  };
}

export async function GET() {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const row = (await getDb().select().from(worldState).limit(1))[0];
    return NextResponse.json({ settings: fromMeta(readMeta(row?.metadata)) });
  } catch (err) {
    return adminFail(err);
  }
}

export async function POST(request: Request) {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;

  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const reauth = await requireAdminPasswordConfirm(gate.actor, String(body.confirmPassword ?? ""));
  if (!reauth.ok) return reauth.response;

  const portraitPublishMode =
    body.portraitPublishMode === "publish_immediate" ? "publish_immediate" : "require_approval";
  const relocationPenaltyEnabled = body.relocationPenaltyEnabled === true;
  const relocationPenaltyStrength = clampStrength(body.relocationPenaltyStrength);
  const personalIdeologyChangePenaltyEnabled = body.personalIdeologyChangePenaltyEnabled === true;
  const partyPlatformChangePenaltyEnabled = body.partyPlatformChangePenaltyEnabled === true;

  try {
    const result = await updateWorldMetadata(getDb(), (meta) => ({
      ...meta,
      portraitPublishMode,
      relocationPenaltyEnabled,
      relocationPenaltyStrength,
      personalIdeologyChangePenaltyEnabled,
      partyPlatformChangePenaltyEnabled,
    }));
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }
    return NextResponse.json({ settings: fromMeta(result.meta) });
  } catch (err) {
    return adminFail(err);
  }
}
