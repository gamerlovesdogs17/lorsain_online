import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import {
  bills,
  committees,
  offices,
  officeHolders,
  partyMemberships,
} from "@lorsain/db/schema";
import { and, isNull } from "@lorsain/db/drizzle";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import {
  castLegislativeBallot,
  issueWhip,
  openLegislativeVote,
  postDebateMessage,
  proposeAmendment,
  referBillToCommittee,
  reportFromCommittee,
  scheduleFloor,
  presidentialReview,
  resolveLegislativeVote,
  ensureDefaultCommittees,
  isSittingAssemblyMember,
  getPresidentPoliticianId,
  applyNpcBallots,
} from "@/lib/legislature";

type Params = { params: Promise<{ id: string }> };

async function isSpeaker(politicianId: string) {
  const db = getDb();
  const off = await db.select().from(offices).where(eq(offices.officeType, "assembly_speaker")).limit(1);
  if (!off[0]) return false;
  const hold = await db
    .select()
    .from(officeHolders)
    .where(and(eq(officeHolders.officeId, off[0].id), eq(officeHolders.politicianId, politicianId), isNull(officeHolders.vacatedAt)))
    .limit(1);
  return Boolean(hold[0]);
}

async function isAdmin(account: { role?: string | null }) {
  return account.role === "owner" || account.role === "admin" || account.role === "moderator";
}

export async function POST(request: Request, { params }: Params) {
  const { id: billId } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  let body: { action?: string; [k: string]: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const action = String(body.action ?? "");
  const db = getDb();
  const bill = (await db.select().from(bills).where(eq(bills.id, billId)).limit(1))[0];
  if (!bill) return NextResponse.json({ error: "Bill not found" }, { status: 404 });

  const sitting = await isSittingAssemblyMember(me.id);
  const speaker = await isSpeaker(me.id);
  const admin = await isAdmin(account);

  switch (action) {
    case "refer_committee": {
      if (!speaker && !admin) {
        return NextResponse.json({ error: "Only the Speaker (or admin) may refer bills" }, { status: 403 });
      }
      await ensureDefaultCommittees(db);
      const committeeId = String(body.committeeId ?? "");
      let cid = committeeId;
      if (!cid) {
        const c = (await db.select().from(committees).limit(1))[0];
        cid = c?.id ?? "";
      }
      if (!cid) return NextResponse.json({ error: "No committee available" }, { status: 400 });
      const r = await referBillToCommittee(db, { billId, committeeId: cid });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true });
    }
    case "committee_report": {
      // Committee reporting is an institutional act  -  Speaker/moderator for Phase 2;
      // ordinary members cannot self-report bills out of committee via the API.
      if (!speaker && !admin) {
        return NextResponse.json({ error: "Only the Speaker (or admin) may file committee reports" }, { status: 403 });
      }
      const recommendation = body.recommendation as "advance" | "amend" | "kill";
      if (!["advance", "amend", "kill"].includes(recommendation)) {
        return NextResponse.json({ error: "Invalid recommendation" }, { status: 400 });
      }
      const r = await reportFromCommittee(db, {
        billId,
        recommendation,
        report: typeof body.report === "string" ? body.report : undefined,
      });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true });
    }
    case "schedule_floor": {
      if (!speaker && !admin) {
        return NextResponse.json({ error: "Only the Speaker (or admin) may schedule floor debate" }, { status: 403 });
      }
      const r = await scheduleFloor(db, { billId });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true });
    }
    case "open_vote": {
      if (!speaker && !admin) {
        return NextResponse.json({ error: "Only the Speaker (or admin) may open votes" }, { status: 403 });
      }
      const purpose = (body.purpose as "passage" | "override" | "amendment") ?? "passage";
      const hours = Number(body.hours ?? 24);
      const closesAt = new Date(Date.now() + Math.max(0.01, hours) * 3600_000);
      // Dev/admin may open already-closed window for fixtures
      const forceClosed = body.forceClosed === true && admin;
      const amendmentId = typeof body.amendmentId === "string" ? body.amendmentId : undefined;
      if (purpose === "amendment" && !amendmentId) {
        return NextResponse.json({ error: "amendmentId required for amendment votes" }, { status: 400 });
      }
      const thresholdKind =
        body.thresholdKind === "simple_majority" ||
        body.thresholdKind === "absolute_majority" ||
        body.thresholdKind === "constitutional_override"
          ? body.thresholdKind
          : purpose === "amendment"
            ? "simple_majority"
            : purpose === "override"
              ? "constitutional_override"
              : "absolute_majority";
      const r = await openLegislativeVote(db, {
        billId,
        purpose,
        closesAt: forceClosed ? new Date(Date.now() - 1000) : closesAt,
        openedByPoliticianId: me.id,
        amendmentId,
        thresholdKind,
      });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true, vote: r.vote });
    }
    case "apply_npc_ballots": {
      if (!admin && !speaker) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const voteId = String(body.voteId ?? "");
      if (!voteId) return NextResponse.json({ error: "voteId required" }, { status: 400 });
      const applied = await applyNpcBallots(db, voteId);
      return NextResponse.json({ ok: true, ...applied });
    }
    case "cast_vote": {
      if (!sitting) return NextResponse.json({ error: "Only sitting members may vote" }, { status: 403 });
      const vote = body.vote as "yes" | "no" | "abstain";
      if (!["yes", "no", "abstain"].includes(vote)) {
        return NextResponse.json({ error: "Invalid vote" }, { status: 400 });
      }
      const voteId = String(body.voteId ?? "");
      if (!voteId) return NextResponse.json({ error: "voteId required" }, { status: 400 });
      const r = await castLegislativeBallot(db, { voteId, politicianId: me.id, vote });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true });
    }
    case "resolve_vote": {
      if (!admin && !speaker) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const voteId = String(body.voteId ?? "");
      if (!voteId) return NextResponse.json({ error: "voteId required" }, { status: 400 });
      const r = await resolveLegislativeVote(db, voteId);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true, result: r });
    }
    case "propose_amendment": {
      if (!sitting) return NextResponse.json({ error: "Only sitting members may amend" }, { status: 403 });
      const r = await proposeAmendment(db, {
        billId,
        sponsorId: me.id,
        title: String(body.title ?? "Amendment"),
        bodyDelta: typeof body.bodyDelta === "string" ? body.bodyDelta : undefined,
        provisionsDelta: Array.isArray(body.provisionsDelta) ? body.provisionsDelta : [],
      });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true, amendment: r.amendment });
    }
    case "debate": {
      if (!sitting && !admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const r = await postDebateMessage(db, {
        billId,
        authorId: me.id,
        body: String(body.body ?? ""),
        replyToId: typeof body.replyToId === "string" ? body.replyToId : undefined,
      });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true, message: r.message });
    }
    case "whip": {
      const partyId = String(body.partyId ?? "");
      const recommendation = body.recommendation as "yes" | "no" | "abstain" | "free";
      const voteId = String(body.voteId ?? "");
      if (!partyId || !voteId) return NextResponse.json({ error: "partyId and voteId required" }, { status: 400 });
      const r = await issueWhip(db, {
        voteId,
        partyId,
        issuedBy: me.id,
        recommendation,
        note: typeof body.note === "string" ? body.note : undefined,
      });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true, instruction: r.instruction });
    }
    case "presidential_review": {
      const presidentId = await getPresidentPoliticianId();
      if (me.id !== presidentId && !admin) {
        return NextResponse.json({ error: "Only the President may sign or return bills" }, { status: 403 });
      }
      const decision = body.decision as "sign" | "return";
      if (!["sign", "return"].includes(decision)) {
        return NextResponse.json({ error: "Invalid decision" }, { status: 400 });
      }
      const r = await presidentialReview({
        billId,
        decision,
        note: typeof body.note === "string" ? body.note : undefined,
        actorPoliticianId: me.id === presidentId ? me.id : null,
      });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      return NextResponse.json({ ok: true, bill: r.bill });
    }
    default:
      return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  }
}
