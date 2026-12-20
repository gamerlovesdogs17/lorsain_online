import { type Db, type Document } from "mongodb";
import { usersCollection } from "@/lib/db/repositories/users";
import { getActionAuditLogCollection } from "@/lib/db/collections/actionAuditLog";
import { getAccountFieldsMode, getUsernameMode } from "./mode";
import { FORMER_USERNAME_DAYS } from "./rules";

export const FEED_LOCK_ID = "account-fields-feed";

/** External account-feed polling is removed; accounts and credentials are local only. */
export function startAccountFieldsConsumer(): boolean {
  return false;
}

export interface AccountFieldsStatus {
  mode: string;
  usernameMode: string;
  usernameChangesLast30Days: number;
  cursor: number;
  lastPollAt: string | null;
  lastError: string | null;
  accountsWithoutLocalPassword: number;
  /** Sign-ins refused fail-closed (central check unavailable, no local password) in the last hour. */
  failClosedLastHour: number;
  /** The same per UTC hour for the last 24 hours, newest first, hours with refusals only. */
  failClosedByHour: { hour: string; count: number }[];
}

async function countRecentUsernameChanges(db: Db, since: Date): Promise<number> {
  const rows = await usersCollection<Document>(db)
    .aggregate<{ n: number }>([
      { $match: { "usernameHistory.changedAt": { $gte: since } } },
      { $unwind: "$usernameHistory" },
      { $match: { "usernameHistory.changedAt": { $gte: since } } },
      { $count: "n" },
    ])
    .toArray();
  return rows[0]?.n ?? 0;
}

export async function getAccountFieldsStatus(db: Db): Promise<AccountFieldsStatus> {
  const accountsWithoutLocalPassword = await usersCollection<Document>(db).countDocuments({
    passwordSupersededAt: { $exists: true },
  });
  const since = new Date(Date.now() - FORMER_USERNAME_DAYS * 86_400_000);
  const usernameChangesLast30Days = await countRecentUsernameChanges(db, since);
  const failClosed = await countFailClosedRefusals(db, new Date());
  return {
    mode: getAccountFieldsMode(),
    usernameMode: getUsernameMode(),
    usernameChangesLast30Days,
    cursor: 0,
    lastPollAt: null,
    lastError: null,
    accountsWithoutLocalPassword,
    failClosedLastHour: failClosed.lastHour,
    failClosedByHour: failClosed.byHour,
  };
}

/**
 * Sign-ins refused because the central check was unavailable and the account has no local password
 * (login audit reason central_unavailable): the last hour, and per hour for the last 24 hours (UTC hour
 * starts, newest first, only hours with refusals).
 */
export async function countFailClosedRefusals(
  db: Db,
  now: Date
): Promise<{ lastHour: number; byHour: { hour: string; count: number }[] }> {
  const col = await getActionAuditLogCollection(db);
  const match = { action: "auth.login", reason: "central_unavailable" };
  const lastHour = await col.countDocuments({
    ...match,
    ts: { $gte: new Date(now.getTime() - 3_600_000) },
  });
  const rows = await col
    .aggregate<{ _id: string; count: number }>([
      { $match: { ...match, ts: { $gte: new Date(now.getTime() - 24 * 3_600_000) } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%dT%H:00Z", date: "$ts" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: -1 } },
    ])
    .toArray();
  return { lastHour, byHour: rows.map((r) => ({ hour: r._id, count: r.count })) };
}
