import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { introduceBill, listBills, isSittingAssemblyMember } from "@/lib/legislature";
import { POLICY_LEVERS } from "@lorsain/db/schema";

export async function GET() {
  const rows = await listBills(50);
  return NextResponse.json({ bills: rows, levers: POLICY_LEVERS });
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });
  if (!(await isSittingAssemblyMember(me.id))) {
    return NextResponse.json({ error: "Only sitting Assembly members may introduce bills" }, { status: 403 });
  }

  let body: {
    title?: string;
    summary?: string;
    body?: string;
    provisions?: Array<{ lever: string; delta: number; note?: string }>;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.title?.trim()) {
    return NextResponse.json({ error: "Title required" }, { status: 400 });
  }

  const result = await introduceBill({
    politicianId: me.id,
    title: body.title,
    summary: body.summary,
    body: body.body,
    provisions: body.provisions,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, bill: result.bill });
}
