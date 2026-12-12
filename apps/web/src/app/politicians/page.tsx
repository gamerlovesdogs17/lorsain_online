import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { PoliticianDirectory } from "@/components/politicians/PoliticianDirectory";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";

export const dynamic = "force-dynamic";

export default async function PoliticiansPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  const account = await getCurrentAccount().catch(() => null);
  const me = account ? await getOwnedPolitician(account.id) : null;

  return (
    <GameShell
      gameDateLabel={gameDateLabel}
      player={
        me
          ? {
              fullName: me.fullName,
              initials: me.fullName.slice(0, 2).toUpperCase(),
              partyShort: null,
              partyColor: "#5a7d8c",
              constituencyLabel: null,
            }
          : account
            ? {
                fullName: account.username,
                initials: account.username.slice(0, 2).toUpperCase(),
                partyShort: null,
                partyColor: "#5a7d8c",
                constituencyLabel: null,
              }
            : null
      }
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">People</p>
        <h1>Politician directory</h1>
        <p className="lo-page-sub">
          Search active politicians by name, party, region, or office. Retired and reserve figures are
          omitted from this list.
        </p>
      </div>
      <PoliticianDirectory />
      <p style={{ marginTop: 16, fontSize: "0.85rem" }}>
        <Link href="/agenda">Agenda</Link>
      </p>
    </GameShell>
  );
}
