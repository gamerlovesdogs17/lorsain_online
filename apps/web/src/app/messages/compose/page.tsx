import Link from "next/link";
import { redirect } from "next/navigation";
import { ne } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { ComposeForm } from "@/components/messages/ComposeForm";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { politicians } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function ComposeMessagePage() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  const me = await getOwnedPolitician(account.id);
  if (!me) redirect("/create");

  const db = getDb();
  const recipients = await db
    .select({ id: politicians.id, fullName: politicians.fullName, slug: politicians.slug })
    .from(politicians)
    .where(ne(politicians.id, me.id))
    .limit(80);

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={{
        fullName: me.fullName,
        initials: me.fullName.slice(0, 2).toUpperCase(),
        partyShort: null,
        partyColor: "#5a7d8c",
        constituencyLabel: null,
      }}
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">Communications</p>
        <h1>New message</h1>
        <p className="lo-page-sub">Server-authoritative · rate-limited · no attachments.</p>
      </div>
      <div className="lo-card" style={{ maxWidth: 560 }}>
        <ComposeForm recipients={recipients} />
      </div>
      <p style={{ marginTop: 16 }}>
        <Link href="/messages" className="lo-btn lo-btn-ghost">
          ← Inbox
        </Link>
      </p>
    </GameShell>
  );
}
