import { NextResponse } from "next/server";
import { appointMinister, getApiActor } from "@/lib/executive";

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor.ok) return NextResponse.json({ error: actor.error }, { status: actor.status });

  let body: { portfolioId?: string; appointeeId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.portfolioId || !body.appointeeId) {
    return NextResponse.json({ error: "portfolioId and appointeeId required" }, { status: 400 });
  }

  const result = await appointMinister({
    actorPoliticianId: actor.me.id,
    portfolioId: body.portfolioId,
    appointeeId: body.appointeeId,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, appointment: result.appointment });
}
