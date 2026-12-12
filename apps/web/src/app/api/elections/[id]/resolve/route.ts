import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { resolveElection } from "@/lib/elections";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const election = await resolveElection(id);
    return NextResponse.json({ ok: true, election });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Resolve failed" },
      { status: 400 },
    );
  }
}
