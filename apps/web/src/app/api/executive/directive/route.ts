import { NextResponse } from "next/server";
import { issueMinisterialDirective } from "@lorsain/db/services/executive";
import { getDb } from "@/lib/db";
import { getApiActor } from "@/lib/executive";

/** Ministerial policy directive  -  real portfolio action, not a read-only lever list. */
export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor.ok) return NextResponse.json({ error: actor.error }, { status: actor.status });

  let body: {
    portfolioId?: string;
    lever?: string;
    delta?: number;
    title?: string;
    note?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.portfolioId || !body.lever || !body.title || body.delta == null) {
    return NextResponse.json(
      { error: "portfolioId, lever, delta, and title are required" },
      { status: 400 },
    );
  }

  const result = await issueMinisterialDirective(getDb(), {
    actorPoliticianId: actor.me.id,
    portfolioId: body.portfolioId,
    lever: body.lever,
    delta: Number(body.delta),
    title: String(body.title),
    note: typeof body.note === "string" ? body.note : undefined,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, directive: result.directive }, { status: 201 });
}
