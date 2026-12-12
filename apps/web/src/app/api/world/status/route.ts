import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { ensureActionAllowance } from "@/lib/elections";
import { getPublicWorldStatus } from "@/lib/world-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const world = await getPublicWorldStatus();
  const account = await getCurrentAccount().catch(() => null);

  let actions: { remaining: number; granted: number; spent: number } | null = null;
  if (account) {
    const me = await getOwnedPolitician(account.id);
    if (me) {
      const allowance = await ensureActionAllowance(me.id);
      actions = {
        remaining: Math.max(0, allowance.granted - allowance.spent),
        granted: allowance.granted,
        spent: allowance.spent,
      };
    }
  }

  return NextResponse.json(
    {
      ...world,
      authenticated: Boolean(account),
      actions,
      reconcileAfterMs: 30_000,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
