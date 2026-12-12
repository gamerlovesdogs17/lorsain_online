import { NextResponse } from "next/server";
import {
  CommunicationsError,
  createGroupThread,
  listThreadsForPolitician,
} from "@lorsain/db/services/communications";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { getOwnedPolitician } from "@/lib/owned-politician";

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const threads = await listThreadsForPolitician(getDb(), me.id);
  return NextResponse.json({ threads });
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  let body: {
    title?: string;
    kind?: "group" | "party" | "coalition";
    participantPoliticianIds?: string[];
    partyId?: string;
    coalitionAgreementId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const created = await createGroupThread(getDb(), {
      createdByPoliticianId: me.id,
      title: String(body.title ?? "").trim(),
      kind: body.kind ?? "group",
      participantPoliticianIds: body.participantPoliticianIds ?? [],
      partyId: body.partyId,
      coalitionAgreementId: body.coalitionAgreementId,
    });
    return NextResponse.json(
      { ok: true, threadId: created.threadId, participantCount: created.participantCount, thread: created },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof CommunicationsError) {
      const status =
        err.code === "forbidden" ? 403 : err.code === "not_found" ? 404 : err.code === "capacity" ? 409 : 400;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    throw err;
  }
}
