import Link from "next/link";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { redirect } from "next/navigation";
import { eq } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { ComposeForm } from "@/components/messages/ComposeForm";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician, getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { politicians } from "@lorsain/db/schema";

export const dynamic = "force-dynamic";

type Props = { searchParams?: Promise<{ to?: string; slug?: string }> };

export default async function ComposeMessagePage({ searchParams }: Props) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  const me = await getOwnedPolitician(account.id);
  if (!me) redirect("/create");
  const shellPlayer = await getShellPlayer(account.id, account.username);
  const sp = (await searchParams) ?? {};
  const preselectKey = (sp.to || sp.slug || "").trim();

  let initialRecipient: { id: string; fullName: string; slug: string; partyShort?: string | null } | null =
    null;
  if (preselectKey) {
    const db = getDb();
    const rows = await db
      .select({ id: politicians.id, fullName: politicians.fullName, slug: politicians.slug })
      .from(politicians)
      .where(eq(politicians.slug, preselectKey))
      .limit(1);
    if (rows[0] && rows[0].id !== me.id) {
      initialRecipient = rows[0];
    } else {
      const byId = await db
        .select({ id: politicians.id, fullName: politicians.fullName, slug: politicians.slug })
        .from(politicians)
        .where(eq(politicians.id, preselectKey))
        .limit(1);
      if (byId[0] && byId[0].id !== me.id) initialRecipient = byId[0];
    }
  }

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Communications</p>
        <h1>New message</h1>
        <p className="lo-page-sub">Write to another politician. Search by name to find your recipient.</p>
      </div>
      <div className="lo-card" style={{ maxWidth: 560 }}>
        <ComposeForm excludeId={me.id} initialRecipient={initialRecipient} />
      </div>
      <p style={{ marginTop: 16 }}>
        <Link href="/messages" className="lo-btn lo-btn-ghost">
          ← Inbox
        </Link>
      </p>
    </GameShell>
  );
}
