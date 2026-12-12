import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { GameShell } from "@/components/shell/GameShell";
import { ThreadView } from "@/components/messages/ThreadView";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function ThreadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");
  const me = await getOwnedPolitician(account.id);
  if (!me) redirect("/create");
  const { id } = await params;
  if (!id) notFound();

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
        <p className="lo-eyebrow">Group thread</p>
        <h1>Conversation</h1>
      </div>
      <p style={{ marginBottom: 12 }}>
        <Link href="/messages/threads" className="lo-btn lo-btn-ghost">
          ← Threads
        </Link>
      </p>
      <ThreadView threadId={id} />
    </GameShell>
  );
}
