import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";

export async function GET() {
  try {
    const account = await getCurrentAccount();
    if (!account) {
      return NextResponse.json({ account: null }, { status: 401 });
    }
    return NextResponse.json({ account });
  } catch (err) {
    console.error("me failed", err);
    return NextResponse.json({ error: "Session unavailable" }, { status: 503 });
  }
}
