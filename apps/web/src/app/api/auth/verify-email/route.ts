import { NextResponse } from "next/server";
import { consumeVerificationToken } from "@/lib/email/verification";

export async function POST(request: Request) {
  let body: { token?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const token = body.token ?? "";
  if (!token) return NextResponse.json({ error: "Token required" }, { status: 400 });

  try {
    const result = await consumeVerificationToken(token);
    if (!result.ok) {
      return NextResponse.json({ error: "Invalid or expired token" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("verify-email failed", err);
    return NextResponse.json({ error: "Verification unavailable" }, { status: 503 });
  }
}
