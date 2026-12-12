import { NextResponse } from "next/server";
import { dismissMinister, getApiActor } from "@/lib/executive";

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor.ok) return NextResponse.json({ error: actor.error }, { status: actor.status });

  let body: { portfolioId?: string; reason?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.portfolioId) {
    return NextResponse.json({ error: "portfolioId required" }, { status: 400 });
  }

  const result = await dismissMinister({
    actorPoliticianId: actor.me.id,
    portfolioId: body.portfolioId,
    reason: body.reason,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
