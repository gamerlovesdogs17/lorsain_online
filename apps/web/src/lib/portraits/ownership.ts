import { and, eq, isNull } from "@lorsain/db/drizzle";
import { accountOwnership, politicians } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

export async function requireOwnedPolitician(accountId: string, politicianId: string) {
  const db = getDb();
  const rows = await db
    .select({
      politicianId: politicians.id,
      isNpc: politicians.isNpc,
      portraitKey: politicians.portraitKey,
      slug: politicians.slug,
      fullName: politicians.fullName,
    })
    .from(accountOwnership)
    .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
    .where(
      and(
        eq(accountOwnership.accountId, accountId),
        eq(accountOwnership.politicianId, politicianId),
        isNull(accountOwnership.releasedAt),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row || row.isNpc) return null;
  return row;
}
