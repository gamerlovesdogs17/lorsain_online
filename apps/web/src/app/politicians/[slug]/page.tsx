import Link from "next/link";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { notFound } from "next/navigation";
import { and, alias, desc, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import { PoliticianActions } from "@/components/politicians/PoliticianActions";
import { BioEditor } from "@/components/politicians/BioEditor";
import { RelocateHome } from "@/components/politicians/RelocateHome";
import { StatementComposer } from "@/components/statements/StatementComposer";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { worldState } from "@lorsain/db/schema";
import { readMeta } from "@lorsain/db/services/world-metadata";
import {
  accountOwnership,
  politicians,
  parties,
  partyMemberships,
  portraitVariants,
  politicalEndorsements,
  politicalAlliances,
  politicalStatements,
  officeHolders,
  offices,
} from "@lorsain/db/schema";
import { getConstituency } from "@lorsain/content/geography";
import { backgroundLabel, genderLabel } from "@lorsain/types";
import { initialsFromName } from "@/lib/slug";
import { ReportPortraitButton } from "@/components/moderation/ReportPortraitButton";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

function portraitAssetUrl(portraitKey: string, variant: string): string {
  // portraits/{politicianId}/{hash}
  const parts = portraitKey.split("/");
  const politicianId = parts[1];
  const hash = parts[2];
  return `/api/portraits/asset/${politicianId}/${hash}/${variant}.webp`;
}

export default async function PoliticianProfilePage({ params }: Props) {
  const { slug } = await params;
  let account = null as Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch {
    account = null;
  }

  let politician: typeof politicians.$inferSelect | null = null;
  let party: { shortName: string; colorHex: string; name: string } | null = null;
  let isOwner = false;
  let activeVariantKey: string | null = null;
  let endorsements: { fromName: string; statement: string | null }[] = [];
  let alliances: { peerName: string; label: string }[] = [];
  let statements: { body: string; audience: string; createdAt: Date }[] = [];
  let heldOffices: { name: string }[] = [];
  let canPartyComms = false;

  try {
    const db = getDb();
    const rows = await db.select().from(politicians).where(eq(politicians.slug, slug)).limit(1);
    politician = rows[0] ?? null;
    if (politician) {
      const mem = await db
        .select({
          shortName: parties.shortName,
          colorHex: parties.colorHex,
          name: parties.name,
          role: partyMemberships.role,
        })
        .from(partyMemberships)
        .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
        .where(
          and(eq(partyMemberships.politicianId, politician.id), isNull(partyMemberships.leftAt)),
        )
        .limit(1);
      party = mem[0] ?? null;

      if (account) {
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
        isOwner = Boolean(owned[0]);
        if (isOwner && mem[0]) {
          canPartyComms = ["leader", "deputy", "whip", "spokesperson"].includes(mem[0].role);
        }
      }

      if (politician.portraitKey && !politician.isNpc) {
        const variants = await db
          .select({ storageKey: portraitVariants.storageKey, variant: portraitVariants.variant })
          .from(portraitVariants)
          .where(
            and(
              eq(portraitVariants.politicianId, politician.id),
              eq(portraitVariants.isActive, true),
              eq(portraitVariants.variant, "200w"),
            ),
          )
          .limit(1);
        if (variants[0]) activeVariantKey = politician.portraitKey;
      }

      const fromPol = alias(politicians, "from_pol");
      endorsements = await db
        .select({
          fromName: fromPol.fullName,
          statement: politicalEndorsements.statement,
        })
        .from(politicalEndorsements)
        .innerJoin(fromPol, eq(politicalEndorsements.fromPoliticianId, fromPol.id))
        .where(
          and(
            eq(politicalEndorsements.toPoliticianId, politician.id),
            isNull(politicalEndorsements.withdrawnAt),
          ),
        )
        .limit(12);

      const peerA = alias(politicians, "peer_a");
      const peerB = alias(politicians, "peer_b");
      const allianceRows = await db
        .select({
          aId: politicalAlliances.politicianAId,
          bId: politicalAlliances.politicianBId,
          aName: peerA.fullName,
          bName: peerB.fullName,
          label: politicalAlliances.label,
        })
        .from(politicalAlliances)
        .innerJoin(peerA, eq(politicalAlliances.politicianAId, peerA.id))
        .innerJoin(peerB, eq(politicalAlliances.politicianBId, peerB.id))
        .where(
          and(
            isNull(politicalAlliances.endedAt),
            // match either side  -  filtered in JS
          ),
        )
        .limit(40);
      alliances = allianceRows
        .filter((r) => r.aId === politician!.id || r.bId === politician!.id)
        .map((r) => ({
          peerName: r.aId === politician!.id ? r.bName : r.aName,
          label: r.label,
        }))
        .slice(0, 8);

      statements = await db
        .select({
          body: politicalStatements.body,
          audience: politicalStatements.audience,
          createdAt: politicalStatements.createdAt,
        })
        .from(politicalStatements)
        .where(
          and(
            eq(politicalStatements.authorPoliticianId, politician.id),
            isNull(politicalStatements.removedAt),
            eq(politicalStatements.audience, "public"),
          ),
        )
        .orderBy(desc(politicalStatements.createdAt))
        .limit(8);

      heldOffices = await db
        .select({ name: offices.name })
        .from(officeHolders)
        .innerJoin(offices, eq(officeHolders.officeId, offices.id))
        .where(and(eq(officeHolders.politicianId, politician.id), isNull(officeHolders.vacatedAt)))
        .limit(5);
    }
  } catch {
    notFound();
  }

  if (!politician) notFound();

  const constituency = politician.homeConstituencyId
    ? getConstituency(politician.homeConstituencyId)
    : undefined;
  const color = party?.colorHex ?? "#5a7d8c";
  const initials = initialsFromName(politician.fullName);
  const showUploaded = Boolean(activeVariantKey && !politician.isNpc);

  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const ws = await getDb().select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const penaltyEnabled = readMeta(ws[0]?.metadata).relocationPenaltyEnabled === true;

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <div className="lo-inst-banner lo-profile-banner">
        <div className="lo-profile-hero" style={{ margin: 0, background: "transparent", border: "none", boxShadow: "none" }}>
          <PoliticianPortrait
            fullName={politician.fullName}
            initials={initials}
            partyColor={color}
            portraitUrl={showUploaded && activeVariantKey ? portraitAssetUrl(activeVariantKey, "200w") : null}
            size={112}
          />
          <div style={{ minWidth: 0 }}>
            <p className="lo-eyebrow">{politician.isNpc ? "NPC dossier" : "Politician dossier"}</p>
            <h1 style={{ fontSize: "1.85rem", margin: "4px 0" }}>{politician.fullName}</h1>
            <p className="lo-page-sub" style={{ margin: 0 }}>
              {[
                party?.name,
                constituency ? `${constituency.name} · ${constituency.plurality_province_name}` : null,
                heldOffices[0]?.name,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        <div className="lo-inst-banner-meta">
          {party?.shortName ? <span className="lo-pill" style={{ borderColor: color }}>{party.shortName}</span> : null}
          {heldOffices.slice(0, 2).map((o) => (
            <span key={o.name} className="lo-pill">{o.name}</span>
          ))}
        </div>
      </div>

      <nav className="lo-bill-nav" aria-label="Profile sections">
        <a href="#identity" className="lo-bill-nav-link">Identity</a>
        <a href="#record" className="lo-bill-nav-link">Record</a>
        <a href="#statements" className="lo-bill-nav-link">Statements</a>
      </nav>

      <div className="lo-agenda-grid">
      <div className="lo-card" id="identity" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Identity</h2>
        <dl className="lo-dl">
          <div>
            <dt>Background</dt>
            <dd>{backgroundLabel(politician.backgroundArchetype)}</dd>
          </div>
          <div>
            <dt>Gender</dt>
            <dd>{genderLabel(politician.gender)}</dd>
          </div>
          <div>
            <dt>Portrait</dt>
            <dd>{showUploaded ? "Uploaded" : "Default portrait"}</dd>
          </div>
          {!isOwner ? (
            <div>
              <dt>Bio</dt>
              <dd>{politician.bio?.trim() || "No public bio yet."}</dd>
            </div>
          ) : null}
        </dl>
        {isOwner ? <BioEditor initialBio={politician.bio?.trim() ?? ""} /> : null}
        {isOwner ? (
          <RelocateHome currentId={politician.homeConstituencyId} penaltyEnabled={penaltyEnabled} />
        ) : null}
        <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
          <Link href="/agenda" className="lo-btn lo-btn-ghost">
            ← Agenda
          </Link>
          {isOwner ? (
            <Link href={`/politicians/${slug}/portrait`} className="lo-btn lo-btn-primary">
              Customize portrait
            </Link>
          ) : null}
          {!isOwner && account && showUploaded ? (
            <ReportPortraitButton politicianId={politician.id} />
          ) : null}
        </div>
        {!isOwner && account ? (
          <PoliticianActions politicianId={politician.id} slug={slug} />
        ) : null}
      </div>

      {isOwner ? <StatementComposer canPartyComms={canPartyComms} /> : null}

      <aside id="record">
      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Endorsements</h2>
        {endorsements.length === 0 ? (
          <p style={{ margin: 0, color: "var(--color-text-muted)", fontSize: "0.85rem" }}>
            No public endorsements yet.
          </p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {endorsements.map((e, i) => (
              <li key={i} style={{ marginBottom: 6 }}>
                <strong>{e.fromName}</strong>
                {e.statement ? `  -  “${e.statement}”` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Alliances</h2>
        {alliances.length === 0 ? (
          <p style={{ margin: 0, color: "var(--color-text-muted)", fontSize: "0.85rem" }}>
            No declared alliances.
          </p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {alliances.map((a, i) => (
              <li key={i}>
                {a.peerName} · {a.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      </aside>
      </div>

      <div className="lo-card" id="statements">
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Public statements</h2>
        {statements.length === 0 ? (
          <p style={{ margin: 0, color: "var(--color-text-muted)", fontSize: "0.85rem" }}>
            No public statements yet.
          </p>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            {statements.map((s, i) => (
              <li key={i} style={{ borderLeft: `3px solid ${color}`, paddingLeft: 12 }}>
                <p style={{ margin: 0 }}>{s.body}</p>
                <p style={{ margin: "4px 0 0", fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {s.createdAt.toISOString().slice(0, 10)} · {s.audience}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </GameShell>
  );
}
