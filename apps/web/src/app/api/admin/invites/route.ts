import { NextResponse } from "next/server";
import { z } from "zod";
import { createInvite, listInvites, revokeInvite } from "@lorsain/db/services/admin";
import { getDb } from "@/lib/db";
import { adminFail, requireAdminPasswordConfirm, requireAdminRequest } from "@/lib/admin-api";

const CreateBody = z.object({
  note: z.string().max(200).optional(),
  maxUses: z.number().int().min(1).max(20).optional(),
  expiresInDays: z.number().int().min(1).max(90).optional(),
});

const RevokeBody = z.object({
  inviteId: z.string().uuid(),
  action: z.literal("revoke"),
  confirmPassword: z.string().min(1),
});

export async function GET() {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const invites = await listInvites(getDb(), gate.actor);
    return NextResponse.json({ invites });
  } catch (err) {
    return adminFail(err);
  }
}

export async function POST(request: Request) {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  const body = await request.json().catch(() => null);
  const revoke = RevokeBody.safeParse(body);
  if (revoke.success) {
    const reauth = await requireAdminPasswordConfirm(gate.actor, revoke.data.confirmPassword);
    if (!reauth.ok) return reauth.response;
    try {
      await revokeInvite(getDb(), gate.actor, revoke.data.inviteId);
      return NextResponse.json({ ok: true });
    } catch (err) {
      return adminFail(err);
    }
  }
  const created = CreateBody.safeParse(body ?? {});
  if (!created.success) {
    return NextResponse.json({ error: "Invalid invite request" }, { status: 400 });
  }
  try {
    const result = await createInvite(getDb(), gate.actor, created.data);
    return NextResponse.json({ ok: true, token: result.token, invite: result.invite }, { status: 201 });
  } catch (err) {
    return adminFail(err);
  }
}
