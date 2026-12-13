import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import { portraitVariants } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { requireOwnedPolitician } from "@/lib/portraits/ownership";
import { getObjectStorage } from "@/lib/storage";

type Params = { params: Promise<{ politicianId: string; hash: string; file: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { politicianId, hash, file } = await params;
  if (!/^(400w|200w|80w)\.webp$/.test(file)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const storageKey = `portraits/${politicianId}/${hash}/${file}`;
  const variantName = file.replace(/\.webp$/, "");

  let cacheControl = "public, max-age=31536000, immutable";
  try {
    const db = getDb();
    const rows = await db
      .select({
        isActive: portraitVariants.isActive,
        moderationStatus: portraitVariants.moderationStatus,
      })
      .from(portraitVariants)
      .where(
        and(
          eq(portraitVariants.politicianId, politicianId),
          eq(portraitVariants.storageKey, storageKey),
          eq(portraitVariants.variant, variantName),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row || row.moderationStatus === "rejected") {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    // Approved art may remain deliverable while inactive so a pending replacement
    // does not blank the public portrait. Owner remove / moderator reject mark rejected.
    if (row.moderationStatus === "approved") {
      // public immutable
    } else if (row.moderationStatus === "pending") {
      if (!row.isActive) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      const account = await getCurrentAccount().catch(() => null);
      if (!account) {
        return NextResponse.json({ error: "Pending moderation" }, { status: 404 });
      }
      const owned = await requireOwnedPolitician(account.id, politicianId);
      if (!owned) {
        return NextResponse.json({ error: "Pending moderation" }, { status: 404 });
      }
      // Owner may preview pending upload; public waits for approval.
      cacheControl = "private, max-age=60";
    } else if (!row.isActive) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }

  const obj = await getObjectStorage().get(storageKey);
  if (!obj) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return new NextResponse(new Uint8Array(obj.bytes), {
    status: 200,
    headers: {
      "Content-Type": obj.contentType,
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
