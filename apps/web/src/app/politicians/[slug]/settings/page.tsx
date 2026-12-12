import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { BioEditor } from "@/components/politicians/BioEditor";
import { RelocateHome } from "@/components/politicians/RelocateHome";
import { StatementComposer } from "@/components/statements/StatementComposer";
import { PolicyPositionsPanel } from "@/components/issues/PolicyPositionsPanel";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { getLiveGameDateLabel } from "@/lib/live-world";
import {
  accountOwnership,
  parties,
  partyMemberships,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import { readMeta } from "@lorsain/db/services/world-metadata";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export default async function PoliticianSettingsPage({ params }: Props) {
  const { slug } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect(`/login?next=${encodeURIComponent(`/politicians/${slug}/settings`)}`);

  const db = getDb();
  const rows = await db.select().from(politicians).where(eq(politicians.slug, slug)).limit(1);
  const politician = rows[0];
  if (!politician) notFound();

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

  const mem = await db
    .select({ role: partyMemberships.role })
    .from(partyMemberships)
    .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
    .where(and(eq(partyMemberships.politicianId, politician.id), isNull(partyMemberships.leftAt)))
    .limit(1);
  const canPartyComms = ["leader", "deputy", "whip", "spokesperson"].includes(mem[0]?.role ?? "");

  const ws = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const penaltyEnabled = readMeta(ws[0]?.metadata).relocationPenaltyEnabled === true;
  const shellPlayer = await getShellPlayer(account.id, account.username);

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Profile settings</p>
        <h1>{politician.fullName}</h1>
        <p className="lo-page-sub">
          Customize your public dossier. Changes here update what other players see after
          moderation where required.
        </p>
        <div className="lo-agenda-actions" style={{ marginTop: 12 }}>
          <Link href={`/politicians/${slug}`} className="lo-btn lo-btn-ghost">
            View public profile
          </Link>
          <Link href={`/politicians/${slug}/portrait`} className="lo-btn lo-btn-primary">
            Portrait
          </Link>
          <Link href="/settings" className="lo-btn lo-btn-ghost">
            Account settings
          </Link>
        </div>
      </div>

      <div className="lo-profile-layout">
        <div className="lo-profile-primary">
          <section className="lo-card" id="biography">
            <h2>Biography</h2>
            <BioEditor initialBio={politician.bio?.trim() ?? ""} />
          </section>

          <section className="lo-card" id="home">
            <h2>Home constituency</h2>
            <RelocateHome currentId={politician.homeConstituencyId} penaltyEnabled={penaltyEnabled} />
          </section>

          <section className="lo-card" id="positions">
            <h2>Personal ideological positions</h2>
            <PolicyPositionsPanel />
          </section>

          <section className="lo-card" id="statements">
            <h2>Publish a statement</h2>
            <StatementComposer canPartyComms={canPartyComms} />
          </section>
        </div>
      </div>
    </GameShell>
  );
}
