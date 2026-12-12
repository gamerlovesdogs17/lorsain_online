import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { PortraitUploader } from "@/components/portraits/PortraitUploader";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { accountOwnership, politicians } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export default async function PortraitPage({ params }: Props) {
  const { slug } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");

  const db = getDb();
  const rows = await db.select().from(politicians).where(eq(politicians.slug, slug)).limit(1);
  const politician = rows[0];
  if (!politician || politician.isNpc) notFound();

  const owned = await db
    .select({ id: accountOwnership.id })
    .from(accountOwnership)
    .where(
      and(
        eq(accountOwnership.accountId, account.id),
        eq(accountOwnership.politicianId, politician.id),
        isNull(accountOwnership.releasedAt),
      ),
    )
    .limit(1);
  if (!owned[0]) redirect(`/politicians/${slug}`);

  return (
    <GameShell gameDateLabel={formatGameDate(SCENARIO_START_DATE)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Portrait</p>
        <h1>Customize portrait</h1>
        <p className="lo-page-sub">
          Upload, crop, and zoom. Server re-encodes to WebP variants. NPCs never use uploaded images.
        </p>
      </div>
      <div className="lo-card" style={{ maxWidth: 520 }}>
        <PortraitUploader
          politicianId={politician.id}
          redirectTo={`/politicians/${slug}`}
        />
        <p style={{ marginTop: 16 }}>
          <Link href={`/politicians/${slug}`} className="lo-btn lo-btn-ghost">← Back to profile</Link>
        </p>
      </div>
    </GameShell>
  );
}
