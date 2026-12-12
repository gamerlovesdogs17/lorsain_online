import Link from "next/link";
import { redirect } from "next/navigation";
import { GameShell } from "@/components/shell/GameShell";
import { InboxClient } from "@/components/messages/InboxClient";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  const me = await getOwnedPolitician(account.id);
  if (!me) redirect("/create");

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
        <h1>Messages</h1>
        <p className="lo-page-sub">
          Private politician-to-politician correspondence. Mark IC vs OOC. No file attachments in
          MVP.
        </p>
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <Link href="/messages/compose" className="lo-btn lo-btn-primary">
          New message
        </Link>
        <Link href="/messages/threads" className="lo-btn lo-btn-ghost">
          Group threads
        </Link>
        <Link href="/agenda" className="lo-btn lo-btn-ghost">
          ← Agenda
        </Link>
      </div>

      <div className="lo-card">
        <InboxClient />
      </div>
    </GameShell>
  );
}
