import { NextResponse } from "next/server";
import {
  CommunicationsError,
  getThreadWithMessages,
  leaveThread,
  postToThread,
} from "@lorsain/db/services/communications";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { getOwnedPolitician } from "@/lib/owned-politician";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });
  const { id } = await ctx.params;

  try {
    const data = await getThreadWithMessages(getDb(), {
      threadId: id,
      viewerPoliticianId: me.id,
    });
    return NextResponse.json({
      thread: data.thread,
      messages: data.messages,
      meId: me.id,
    });
  } catch (err) {
    if (err instanceof CommunicationsError) {
      const status = err.code === "forbidden" ? 403 : err.code === "not_found" ? 404 : 400;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    throw err;
  }
}

export async function POST(request: Request, ctx: Ctx) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });
  const { id } = await ctx.params;

  let body: { action?: string; body?: string; channel?: "ic" | "ooc" };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const action = body.action ?? "message";
  try {
    if (action === "leave") {
      await leaveThread(getDb(), { threadId: id, politicianId: me.id });
      return NextResponse.json({ ok: true });
    }
    if (action === "message") {
      const msg = await postToThread(getDb(), {
        threadId: id,
        senderPoliticianId: me.id,
        body: String(body.body ?? ""),
        channel: body.channel ?? "ic",
      });
      return NextResponse.json({ ok: true, message: msg }, { status: 201 });
    }
    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    if (err instanceof CommunicationsError) {
      const status =
        err.code === "forbidden" ? 403 : err.code === "not_found" ? 404 : err.code === "closed" ? 409 : 400;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    throw err;
  }
}
