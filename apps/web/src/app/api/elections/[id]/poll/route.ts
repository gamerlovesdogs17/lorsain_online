import { NextResponse } from "next/server";
import { publicPoll } from "@/lib/elections";

type Params = { params: Promise<{ id: string }> };

/** Imperfect observation only  -  never raw hidden support. */
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  try {
    const poll = await publicPoll(id);
    return NextResponse.json(poll);
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 404 });
  }
}
