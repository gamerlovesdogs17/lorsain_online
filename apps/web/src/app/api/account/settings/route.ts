import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { z } from "zod";
import { accounts } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { normalizePlayerTimezone } from "@/lib/player-time";

const FlatSettingsSchema = z.object({
  emailNotifications: z.boolean().optional(),
  tickSummaryEmail: z.boolean().optional(),
  messageEmail: z.boolean().optional(),
  dataSaving: z.boolean().optional(),
  timezone: z.string().min(1).max(80).optional(),
  /** Presentation-only: admins may hide contextual admin chrome. Default true. */
  showAdminControls: z.boolean().optional(),
  notifyMessages: z.boolean().optional(),
  notifyThreads: z.boolean().optional(),
  notifyModeration: z.boolean().optional(),
});

const SettingsSchema = z.union([
  z.object({ settings: FlatSettingsSchema }),
  FlatSettingsSchema,
]);

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const rows = await db
    .select({ settings: accounts.settings })
    .from(accounts)
    .where(eq(accounts.id, account.id))
    .limit(1);
  const settings = { ...(rows[0]?.settings as Record<string, unknown> | undefined) };
  if (typeof settings.timezone !== "string") {
    settings.timezone = "America/Chicago";
  } else {
    settings.timezone = normalizePlayerTimezone(settings.timezone);
  }
  if (typeof settings.showAdminControls !== "boolean") {
    settings.showAdminControls = true;
  }
  return NextResponse.json({ settings });
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = SettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  const patch =
    "settings" in parsed.data && parsed.data.settings
      ? parsed.data.settings
      : (parsed.data as z.infer<typeof FlatSettingsSchema>);

  const db = getDb();
  const existing = await db
    .select({ settings: accounts.settings })
    .from(accounts)
    .where(eq(accounts.id, account.id))
    .limit(1);
  const prev = (existing[0]?.settings ?? {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...prev, ...patch };
  if (typeof patch.timezone === "string") {
    next.timezone = normalizePlayerTimezone(patch.timezone);
  }

  await db
    .update(accounts)
    .set({ settings: next, updatedAt: new Date() })
    .where(eq(accounts.id, account.id));

  return NextResponse.json({ ok: true, settings: next });
}
