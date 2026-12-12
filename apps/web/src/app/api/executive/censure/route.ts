import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { officeHolders, offices } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";
import { getApiActor, resolveMinisterialCensure, tableMinisterialCensure } from "@/lib/executive";

async function isSpeaker(politicianId: string) {
  const db = getDb();
  const off = await db.select().from(offices).where(eq(offices.officeType, "assembly_speaker")).limit(1);
  if (!off[0]) return false;
  const hold = await db
    .select({ id: officeHolders.id })
    .from(officeHolders)
    .where(
      and(
        eq(officeHolders.officeId, off[0].id),
        eq(officeHolders.politicianId, politicianId),
        isNull(officeHolders.vacatedAt),
      ),
    )
    .limit(1);
  return Boolean(hold[0]);
}

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor.ok) return NextResponse.json({ error: actor.error }, { status: actor.status });

  let body: {
    action?: string;
    targetPoliticianId?: string;
    portfolioId?: string;
    rationale?: string;
    motionId?: string;
    yes?: number;
    no?: number;
    abstain?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const action = String(body.action ?? "table");

  if (action === "table") {
    if (!body.targetPoliticianId) {
      return NextResponse.json({ error: "targetPoliticianId required" }, { status: 400 });
    }
    const result = await tableMinisterialCensure({
      tabledBy: actor.me.id,
      targetPoliticianId: body.targetPoliticianId,
      portfolioId: typeof body.portfolioId === "string" ? body.portfolioId : undefined,
      rationale: typeof body.rationale === "string" ? body.rationale : undefined,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, motion: result.motion });
  }

  if (action === "resolve") {
    const admin = actor.account.role === "admin" || actor.account.role === "moderator";
    if (!(admin || (await isSpeaker(actor.me.id)))) {
      return NextResponse.json({ error: "Only the Speaker (or moderator) may record a censure division" }, { status: 403 });
    }
    if (!body.motionId) {
      return NextResponse.json({ error: "motionId required" }, { status: 400 });
    }
    const result = await resolveMinisterialCensure({
      motionId: body.motionId,
      yes: Number(body.yes ?? 0),
      no: Number(body.no ?? 0),
      abstain: Number(body.abstain ?? 0),
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, passed: result.passed });
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
}
