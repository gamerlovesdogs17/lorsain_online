import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";

export async function GET() {
  try {
    const account = await getCurrentAccount();
    if (!account) {
      return NextResponse.json({ account: null, shellPlayer: null }, { status: 401 });
    }
    const shellPlayer = await getShellPlayer(account.id, account.username);
    return NextResponse.json({ account, shellPlayer });
  } catch (err) {
    console.error("me failed", err);
    return NextResponse.json({ error: "Session unavailable" }, { status: 503 });
  }
}
