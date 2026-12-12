import { NextResponse } from "next/server";
import { isSittingAssemblyMember } from "@/lib/legislature";
import {
  getApiActor,
  getCoalitionAgreements,
  getSittingPresidentId,
  proposeCoalition,
  ratifyCoalition,
} from "@/lib/executive";

export async function GET() {
  const agreements = await getCoalitionAgreements();
  return NextResponse.json({ agreements });
}

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor.ok) return NextResponse.json({ error: actor.error }, { status: actor.status });

  let body: {
    action?: string;
    title?: string;
    body?: string;
    partyIds?: string[];
    commitments?: Array<{ lever: string; note?: string }>;
    agreementId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const action = String(body.action ?? "propose");

  if (action === "propose") {
    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Title required" }, { status: 400 });
    }
    const partyIds = Array.isArray(body.partyIds) ? body.partyIds.filter((id) => typeof id === "string") : [];
    if (partyIds.length === 0) {
      return NextResponse.json({ error: "At least one parliamentary group is required" }, { status: 400 });
    }
    const result = await proposeCoalition({
      proposedBy: actor.me.id,
      title: body.title.trim(),
      body: typeof body.body === "string" ? body.body : undefined,
      partyIds,
      commitments: Array.isArray(body.commitments) ? body.commitments : undefined,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, agreement: result.agreement });
  }

  if (action === "ratify") {
    if (!body.agreementId) {
      return NextResponse.json({ error: "agreementId required" }, { status: 400 });
    }
    const sitting = await isSittingAssemblyMember(actor.me.id);
    const presidentId = await getSittingPresidentId();
    if (!sitting && actor.me.id !== presidentId) {
      return NextResponse.json(
        { error: "Only sitting members or the President may ratify agreements" },
        { status: 403 },
      );
    }
    const result = await ratifyCoalition(body.agreementId);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, agreement: result.agreement });
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
}
