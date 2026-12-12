import { and, eq, isNull } from "@lorsain/db/drizzle";
import { accountOwnership, politicians } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

export async function getOwnedPolitician(accountId: string) {
  const db = getDb();
  const rows = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      isNpc: politicians.isNpc,
    })
    .from(accountOwnership)
    .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
    .where(and(eq(accountOwnership.accountId, accountId), isNull(accountOwnership.releasedAt)))
    .limit(1);
  const row = rows[0];
  if (!row || row.isNpc) return null;
  return row;
}
