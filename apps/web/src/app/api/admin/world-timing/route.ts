import { NextResponse } from "next/server";
import {
  clearPlaceholderNpcBills,
  getWorldTiming,
  pauseWorld,
  previewPlaceholderNpcBills,
  resumeWorld,
  setRegistrationMode,
} from "@lorsain/db/services/world-timing";
import { AdminDeniedError } from "@lorsain/db/services/admin";
import { requireAdminPasswordConfirm, requireAdminRequest, adminFail } from "@/lib/admin-api";
import { getDb } from "@/lib/db";

export async function GET(request: Request) {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const db = getDb();
    const timing = await getWorldTiming(db);
    const url = new URL(request.url);
    if (url.searchParams.get("preview") === "seed_npc_bills") {
      const preview = await previewPlaceholderNpcBills(db);
      return NextResponse.json({ timing, preview });
    }
    return NextResponse.json({ timing });
  } catch (err) {
    return adminFail(err);
  }
}

export async function POST(request: Request) {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;

  let body: {
    action?: string;
    reason?: string;
    mode?: "open" | "invite" | "closed";
    confirmPassword?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const reauth = await requireAdminPasswordConfirm(gate.actor, body.confirmPassword);
  if (!reauth.ok) return reauth.response;

  try {
    const db = getDb();
    if (body.action === "pause") {
      const result = await pauseWorld(db, gate.actor, { reason: body.reason ?? "" });
      return NextResponse.json(result);
    }
    if (body.action === "resume") {
      const result = await resumeWorld(db, gate.actor, { reason: body.reason ?? "" });
      return NextResponse.json(result);
    }
    if (body.action === "registration_mode") {
      if (!body.mode) return NextResponse.json({ error: "mode required" }, { status: 400 });
      const result = await setRegistrationMode(db, gate.actor, body.mode, body.reason ?? "");
      return NextResponse.json(result);
    }
    if (body.action === "clear_placeholder_bills") {
      const result = await clearPlaceholderNpcBills(db, gate.actor);
      return NextResponse.json(result);
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    if (err instanceof AdminDeniedError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return adminFail(err);
  }
}
