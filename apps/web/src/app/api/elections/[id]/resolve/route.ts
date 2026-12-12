import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { resolveElection } from "@/lib/elections";

type Params = { params: Promise<{ id: string }> };

/**
 * Administrative override only (DEF-008).
 * Ordinary players cannot resolve elections — the sim-worker owns automatic processing.
 */
export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = account.role ?? "player";
  if (role !== "admin" && role !== "moderator") {
    return NextResponse.json(
      { error: "Forbidden — election resolution is worker-owned; admin override required" },
      { status: 403 },
    );
  }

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
