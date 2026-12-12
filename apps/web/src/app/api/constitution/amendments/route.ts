import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import {
  castProvincialRatification,
  getConstitutionalState,
  proposeConstitutionalAmendment,
} from "@lorsain/db/services/constitution";

export async function GET() {
  try {
    const state = await getConstitutionalState(getDb());
    return NextResponse.json(state);
  } catch (err) {
    console.error("constitution state failed", err);
    return NextResponse.json({ error: "Constitutional state is temporarily unavailable." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No politician is linked to this account." }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    subjectId?: string;
    alternativeId?: string;
    proposalId?: string;
    provinceId?: string;
    approve?: boolean;
  };

  const db = getDb();
  if (body.action === "propose") {
    if (!body.subjectId || !body.alternativeId) {
      return NextResponse.json(
        { error: "Choose an amendment subject and alternative." },
        { status: 400 },
      );
    }
    const result = await proposeConstitutionalAmendment(db, {
      sponsorId: me.id,
      subjectId: body.subjectId,
      alternativeId: body.alternativeId,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  }

  if (body.action === "provincial_ratify") {
    if (!body.proposalId || !body.provinceId || typeof body.approve !== "boolean") {
      return NextResponse.json(
        { error: "Provide the proposal, province, and consent decision." },
        { status: 400 },
      );
    }
    const result = await castProvincialRatification(db, {
      proposalId: body.proposalId,
      provinceId: body.provinceId,
      approve: body.approve,
      actorPoliticianId: me.id,
      allowNpcGovernor: false,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
