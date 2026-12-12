import { NextResponse } from "next/server";
import { z } from "zod";
import { listAppeals, resolveAppeal } from "@lorsain/db/services/admin";
import { getDb } from "@/lib/db";
import { adminFail, requireAdminRequest } from "@/lib/admin-api";

const ResolveBody = z.object({
  appealId: z.string().uuid(),
  status: z.enum(["accepted", "rejected"]),
  note: z.string().max(500).optional(),
});

export async function GET() {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const appeals = await listAppeals(getDb(), gate.actor, { status: "open" });
    return NextResponse.json({ appeals });
  } catch (err) {
    return adminFail(err);
  }
}

export async function POST(request: Request) {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  const parsed = ResolveBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid appeal action" }, { status: 400 });
  }
  try {
    await resolveAppeal(getDb(), gate.actor, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return adminFail(err);
  }
}
