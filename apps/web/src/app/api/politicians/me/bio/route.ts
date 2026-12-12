import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { politicians } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { rejectIfSuspended } from "@/lib/account-gates";

export async function PUT(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suspended = rejectIfSuspended(account);
  if (suspended) return suspended;

  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "Create a politician first" }, { status: 400 });

  let bio = "";
  try {
    const body = await request.json();
    bio = String(body?.bio ?? "").trim().slice(0, 500);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  await getDb()
    .update(politicians)
    .set({ bio: bio || null, updatedAt: new Date() })
    .where(eq(politicians.id, me.id));

  return NextResponse.json({ ok: true, bio: bio || null });
}
