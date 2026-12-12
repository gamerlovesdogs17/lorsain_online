import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { z } from "zod";
import { accounts } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

const SettingsSchema = z.object({
  settings: z.object({
    notifyMessages: z.boolean().optional(),
    notifyThreads: z.boolean().optional(),
    notifyModeration: z.boolean().optional(),
    dataSaving: z.boolean().optional(),
  }),
});

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const rows = await db
    .select({ settings: accounts.settings })
    .from(accounts)
    .where(eq(accounts.id, account.id))
    .limit(1);
  return NextResponse.json({ settings: rows[0]?.settings ?? {} });
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = SettingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  const db = getDb();
  const existing = await db
    .select({ settings: accounts.settings })
    .from(accounts)
    .where(eq(accounts.id, account.id))
    .limit(1);
  const prev = (existing[0]?.settings ?? {}) as Record<string, unknown>;
  const next = { ...prev, ...parsed.data.settings };

  await db
    .update(accounts)
    .set({ settings: next, updatedAt: new Date() })
    .where(eq(accounts.id, account.id));

  return NextResponse.json({ ok: true, settings: next });
}
