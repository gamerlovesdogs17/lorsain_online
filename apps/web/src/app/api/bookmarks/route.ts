import { NextResponse } from "next/server";
import {
  isBookmarkKind,
  listPoliticalBookmarks,
  removePoliticalBookmark,
  togglePoliticalBookmark,
} from "@lorsain/db/services/political-bookmarks";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const bookmarks = await listPoliticalBookmarks(getDb(), account.id);
  return NextResponse.json({ bookmarks });
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    kind?: string;
    id?: string;
    label?: string;
    href?: string;
    meta?: string | null;
    action?: "toggle" | "remove";
  } | null;

  if (!body?.kind || !isBookmarkKind(body.kind) || !body.id) {
    return NextResponse.json({ error: "Invalid bookmark" }, { status: 400 });
  }

  const db = getDb();
  if (body.action === "remove") {
    await removePoliticalBookmark(db, account.id, body.kind, body.id);
    return NextResponse.json({ bookmarked: false });
  }

  if (!body.label || !body.href) {
    return NextResponse.json({ error: "label and href required to follow" }, { status: 400 });
  }

  const result = await togglePoliticalBookmark(db, account.id, {
    kind: body.kind,
    id: body.id,
    label: body.label,
    href: body.href,
    meta: body.meta ?? null,
  });
  return NextResponse.json(result);
}
