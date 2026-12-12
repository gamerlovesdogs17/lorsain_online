import { NextResponse } from "next/server";
import { addProgrammeItem, getApiActor, getProgrammeItems } from "@/lib/executive";

export async function GET() {
  const items = await getProgrammeItems();
  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor.ok) return NextResponse.json({ error: actor.error }, { status: actor.status });

  let body: { title?: string; notes?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.title?.trim()) {
    return NextResponse.json({ error: "Title required" }, { status: 400 });
  }

  const result = await addProgrammeItem({
    actorPoliticianId: actor.me.id,
    title: body.title.trim(),
    notes: typeof body.notes === "string" ? body.notes : undefined,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, item: result.item });
}
