import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth-session";

export async function POST() {
  try {
    await destroySession();
  } catch (err) {
    console.error("logout failed", err);
  }
  return NextResponse.json({ ok: true });
}
