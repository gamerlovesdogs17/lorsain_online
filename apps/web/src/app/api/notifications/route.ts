import { NextResponse } from "next/server";
import {
  listNotifications,
  markNotificationsRead,
  unreadNotificationCount,
} from "@lorsain/db/services/communications";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  const db = getDb();
  const [items, unread] = await Promise.all([
    listNotifications(db, { accountId: account.id, limit: 40 }),
    unreadNotificationCount(db, account.id),
  ]);
  return NextResponse.json({ notifications: items, unread, unreadCount: unread });
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;

  let body: { ids?: string[]; all?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  await markNotificationsRead(getDb(), {
    accountId: account.id,
    notificationIds: body.ids,
    all: body.all === true,
  });
  return NextResponse.json({ ok: true });
}
