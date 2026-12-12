import { NextResponse } from "next/server";
import { getApiActor, castInstitutionalBallot, tableMinisterialCensure } from "@/lib/executive";

/**
 * Ministerial censure  -  ballot-based only.
 * Ordinary officers (including Speaker) cannot invent yes/no tallies.
 * Resolution is performed by the sim-worker via resolveInstitutionalVote.
 */
export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor.ok) return NextResponse.json({ error: actor.error }, { status: actor.status });

  let body: {
    action?: string;
    targetPoliticianId?: string;
    portfolioId?: string;
    rationale?: string;
    voteId?: string;
    ballot?: "yes" | "no" | "abstain";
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
    return NextResponse.json({ ok: true, motion: result.motion, voteId: result.voteId });
  }

  if (action === "ballot") {
    if (!body.voteId || !body.ballot) {
      return NextResponse.json({ error: "voteId and ballot required" }, { status: 400 });
    }
    if (!["yes", "no", "abstain"].includes(body.ballot)) {
      return NextResponse.json({ error: "Invalid ballot" }, { status: 400 });
    }
    const result = await castInstitutionalBallot({
      voteId: body.voteId,
      politicianId: actor.me.id,
      vote: body.ballot,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (action === "resolve") {
    return NextResponse.json(
      {
        error:
          "Manual tally resolution is forbidden. Censure resolves from Assembly ballots after the vote window closes.",
      },
      { status: 403 },
    );
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
}
