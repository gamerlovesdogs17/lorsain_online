import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAccount } from "@/lib/auth-session";
import { createConstituencyElection } from "@/lib/elections";

const Body = z.object({
  constituencyId: z.string().min(1),
  title: z.string().max(120).optional(),
});

/** Dev/admin helper to open the Phase 2 MVP single-constituency STV election. */
export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const canCreate =
    account.role === "admin" ||
    account.role === "moderator" ||
    process.env.NODE_ENV !== "production" ||
    process.env.ALLOW_PLAYER_ELECTION_CREATE === "true";
  if (!canCreate) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });

  try {
    const election = await createConstituencyElection(parsed.data);
    return NextResponse.json({ ok: true, election }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Create failed" },
      { status: 400 },
    );
  }
}
