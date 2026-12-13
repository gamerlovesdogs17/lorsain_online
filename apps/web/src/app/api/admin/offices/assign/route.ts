import { NextResponse } from "next/server";
import { z } from "zod";
import { AdminDeniedError, isAdminRole } from "@lorsain/db/services/admin";
import { adminAssignPoliticalOffice } from "@lorsain/db/services/admin-office-management";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

const Body = z.object({
  kind: z.enum(["assembly_seat", "president", "assembly_speaker", "cabinet", "party_role"]),
  politicianId: z.string().uuid(),
  seatId: z.string().min(1).optional(),
  portfolioId: z.string().min(1).optional(),
  partyId: z.string().uuid().optional(),
  role: z.enum(["leader", "deputy", "whip", "spokesperson", "member"]).optional(),
  reason: z.string().min(3).max(500),
  confirmDisplace: z.literal(true),
  overrideIncompatibility: z.boolean().optional(),
});

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminRole(account.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const result = await adminAssignPoliticalOffice(
      getDb(),
      { id: account.id, username: account.username, role: account.role },
      parsed.data,
    );
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, displaced: result.displaced });
  } catch (err) {
    if (err instanceof AdminDeniedError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("admin office assign failed", err);
    return NextResponse.json({ error: "Assignment failed" }, { status: 500 });
  }
}
