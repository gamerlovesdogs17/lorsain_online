import Link from "next/link";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { notFound } from "next/navigation";
import { and, alias, desc, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import { PartyIdentity } from "@/components/ui/PartyIdentity";
import { PoliticianIdentity } from "@/components/ui/PoliticianIdentity";
import { PoliticalInteractionPanel } from "@/components/politicians/PoliticalInteractionPanel";
import { formatElectionTitle } from "@/lib/display-names";
import { OrientationSummary } from "@/components/ideology/OrientationSummary";
import { PlatformTable } from "@/components/ideology/PlatformTable";
import { OrientationMeters } from "@/components/viz/OrientationMeters";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { resolvePortraitUrl, getApprovedPortraitUrls } from "@/lib/portraits-batch";
import { formatMembershipRole, formatRealDate } from "@/lib/format-display";
import { getPoliticianPositions } from "@lorsain/db/services/opinion-authoritative";
import {
  accountOwnership,
  politicians,
  parties,
  partyMemberships,
  partyFactions,
  politicalEndorsements,
  politicalAlliances,
  politicalStatements,
  officeHolders,
  offices,
  candidacies,
  elections,
  electionWindows,
  bills,
} from "@lorsain/db/schema";
import { getConstituency } from "@lorsain/content/geography";
import { backgroundLabel, genderLabel } from "@lorsain/types";
import { initialsFromName } from "@/lib/slug";
import { partyAssetUrl } from "@/lib/party-images";
import { ReportPortraitButton } from "@/components/moderation/ReportPortraitButton";
import { BookmarkToggle } from "@/components/qol/BookmarkToggle";
import { RecordRecentVisit } from "@/components/qol/RecordRecentVisit";
import {
  listPublicRelationshipSignals,
  relationshipSignalLabel,
} from "@lorsain/db/services/relationship-signals";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export default async function PoliticianProfilePage({ params }: Props) {
  const { slug } = await params;
  const account = await getCurrentAccount().catch(() => null);
  const db = getDb();

  const rows = await db.select().from(politicians).where(eq(politicians.slug, slug)).limit(1);
  const politician = rows[0];
  if (!politician) notFound();

  const mem = await db
    .select({
      partyId: parties.id,
      shortName: parties.shortName,
      colorHex: parties.colorHex,
      name: parties.name,
      canonId: parties.canonId,
      logoKey: parties.logoKey,
      role: partyMemberships.role,
      factionId: partyMemberships.factionId,
    })
    .from(partyMemberships)
    .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
    .where(and(eq(partyMemberships.politicianId, politician.id), isNull(partyMemberships.leftAt)))
    .limit(1);
  const party = mem[0] ?? null;

  let factionName: string | null = null;
  if (party?.factionId) {
    const f = await db
      .select({ name: partyFactions.name })
      .from(partyFactions)
      .where(eq(partyFactions.id, party.factionId))
      .limit(1);
    factionName = f[0]?.name ?? null;
  }

  let isOwner = false;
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
  }

  const fromPol = alias(politicians, "from_pol");
  const endorsementRows = await db
    .select({
      fromId: fromPol.id,
      fromName: fromPol.fullName,
      fromSlug: fromPol.slug,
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

  const relationshipSignals = await listPublicRelationshipSignals(db, politician.id, 10).catch(
    () => [],
  );

  const peerA = alias(politicians, "peer_a");
  const peerB = alias(politicians, "peer_b");
  const allianceRows = await db
    .select({
      aId: politicalAlliances.politicianAId,
      bId: politicalAlliances.politicianBId,
      aName: peerA.fullName,
      bName: peerB.fullName,
      aSlug: peerA.slug,
      bSlug: peerB.slug,
      label: politicalAlliances.label,
    })
    .from(politicalAlliances)
    .innerJoin(peerA, eq(politicalAlliances.politicianAId, peerA.id))
    .innerJoin(peerB, eq(politicalAlliances.politicianBId, peerB.id))
    .where(isNull(politicalAlliances.endedAt))
    .limit(40);
  const alliances = allianceRows
    .filter((r) => r.aId === politician.id || r.bId === politician.id)
    .map((r) =>
      r.aId === politician.id
        ? { id: r.bId, name: r.bName, slug: r.bSlug, label: r.label }
        : { id: r.aId, name: r.aName, slug: r.aSlug, label: r.label },
    )
    .slice(0, 8);

  const statements = await db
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

  const heldOffices = await db
    .select({
      name: offices.name,
      assumedAt: officeHolders.assumedAt,
      vacatedAt: officeHolders.vacatedAt,
      reason: officeHolders.assumptionReason,
    })
    .from(officeHolders)
    .innerJoin(offices, eq(officeHolders.officeId, offices.id))
    .where(eq(officeHolders.politicianId, politician.id))
    .orderBy(desc(officeHolders.assumedAt))
    .limit(12);

  const currentOffices = heldOffices.filter((o) => !o.vacatedAt);

  const raceHistory = await db
    .select({
      electionId: candidacies.electionId,
      title: electionWindows.title,
      place: candidacies.finishedPlace,
      votes: candidacies.votesReceived,
      declaredAt: candidacies.declaredAt,
      withdrewAt: candidacies.withdrewAt,
      resolvedAt: elections.resolvedAt,
    })
    .from(candidacies)
    .innerJoin(elections, eq(candidacies.electionId, elections.id))
    .leftJoin(electionWindows, eq(electionWindows.electionId, elections.id))
    .where(eq(candidacies.politicianId, politician.id))
    .orderBy(desc(candidacies.declaredAt))
    .limit(12);

  const sponsored = await db
    .select({
      id: bills.id,
      title: bills.title,
      shortCode: bills.shortCode,
      status: bills.status,
      introducedAt: bills.introducedAt,
    })
    .from(bills)
    .where(eq(bills.introducedBy, politician.id))
    .orderBy(desc(bills.introducedAt))
    .limit(10);

  const positions = await getPoliticianPositions(db, politician.id);
  const positionMap = Object.fromEntries(positions.map((p) => [p.issueId, p.position]));

  const relatedIds = [
    ...endorsementRows.map((e) => e.fromId),
    ...alliances.map((a) => a.id),
    ...relationshipSignals.map((r) => r.otherPoliticianId),
  ];
  const relatedPortraits = await getApprovedPortraitUrls(relatedIds);

  const constituency = politician.homeConstituencyId
    ? getConstituency(politician.homeConstituencyId)
    : undefined;
  const color = party?.colorHex ?? "#5a7d8c";
  const initials = initialsFromName(politician.fullName);
  const portrait = await resolvePortraitUrl(politician.id, {
    viewerAccountId: account?.id ?? null,
  });
  const showPublicPortrait = portrait.status === "approved";
  const showOwnerPending = portrait.isOwnerPreview && portrait.status === "pending";
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const logoUrl = partyAssetUrl(party?.logoKey);

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <RecordRecentVisit
        kind="politician"
        id={politician.id}
        label={politician.fullName}
        href={`/politicians/${slug}`}
      />
      <header className="lo-profile-dossier" style={{ ["--party-color" as string]: color }}>
        <PoliticianPortrait
          fullName={politician.fullName}
          initials={initials}
          partyColor={color}
          portraitUrl={portrait.url}
          size={120}
          moderationHint={showOwnerPending ? "pending" : null}
        />
        <div className="lo-profile-dossier-main">
          <p className="lo-eyebrow">
            {currentOffices.some((o) => /president/i.test(o.name))
              ? "Office of the President"
              : currentOffices.some((o) => /minister/i.test(o.name))
                ? "Cabinet minister"
                : currentOffices.length
                  ? "Public officeholder"
                  : politician.isNpc
                    ? "Political figure"
                    : "Politician"}
          </p>
          <h1>{politician.fullName}</h1>
          {currentOffices[0] ? (
            <p className="lo-profile-office-lead">{currentOffices.map((o) => o.name).join(" · ")}</p>
          ) : null}
          <div className="lo-profile-affiliations">
            {party ? (
              <PartyIdentity
                name={party.name}
                shortName={party.shortName}
                colorHex={party.colorHex}
                canonId={party.canonId}
                logoUrl={logoUrl}
                size="sm"
                subtitle={formatMembershipRole(party.role)}
              />
            ) : (
              <span className="lo-pill">Independent</span>
            )}
            {factionName ? <span className="lo-pill">Caucus: {factionName}</span> : null}
            {currentOffices.slice(1).map((o) => (
              <span key={o.name} className="lo-pill">
                {o.name}
              </span>
            ))}
          </div>
          <p className="lo-page-sub" style={{ margin: "8px 0 0" }}>
            {constituency
              ? `Home · ${constituency.name} · ${constituency.plurality_province_name}`
              : "No home constituency set"}
          </p>
        </div>
        <div className="lo-profile-dossier-actions">
          <BookmarkToggle
            kind="politician"
            id={politician.id}
            label={politician.fullName}
            href={`/politicians/${slug}`}
            meta={party?.shortName ?? null}
          />
          {isOwner ? (
            <Link
              href={`/politicians/${slug}/settings`}
              className="lo-btn lo-btn-ghost lo-btn-compact"
            >
              Edit profile
            </Link>
          ) : null}
          {!isOwner && account && showPublicPortrait ? (
            <ReportPortraitButton politicianId={politician.id} />
          ) : null}
        </div>
      </header>

      {!isOwner && account ? (
        <PoliticalInteractionPanel
          politicianId={politician.id}
          slug={slug}
          isNpc={politician.isNpc === true}
        />
      ) : null}

      <nav className="lo-bill-nav" aria-label="Profile sections">
        <a href="#overview" className="lo-bill-nav-link">
          Overview
        </a>
        <a href="#positions" className="lo-bill-nav-link">
          Positions
        </a>
        <a href="#career" className="lo-bill-nav-link">
          Career
        </a>
        <a href="#electoral" className="lo-bill-nav-link">
          Electoral
        </a>
        <a href="#legislative" className="lo-bill-nav-link">
          Legislative
        </a>
        <a href="#activity" className="lo-bill-nav-link">
          Activity
        </a>
        <a href="#relationships" className="lo-bill-nav-link">
          Relationships
        </a>
      </nav>

      <div className="lo-profile-layout">
        <div className="lo-profile-primary">
          <section className="lo-card" id="overview">
            <h2>Overview</h2>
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
                <dd>
                  {showPublicPortrait
                    ? "Approved portrait"
                    : showOwnerPending
                      ? "Pending moderation (visible only to you)"
                      : "Default portrait"}
                </dd>
              </div>
              <div>
                <dt>Bio</dt>
                <dd>{politician.bio?.trim() || "No public bio yet."}</dd>
              </div>
            </dl>
          </section>

          <section className="lo-card" id="positions">
            <h2>Political positions</h2>
            {Object.keys(positionMap).length ? (
              <>
                <OrientationMeters
                  positions={positionMap}
                  primaryLabel={politician.fullName}
                  primaryColor={color}
                />
                <div style={{ marginTop: 14 }}>
                  <OrientationSummary positions={positionMap} compact />
                </div>
                <div style={{ marginTop: 14 }}>
                  <PlatformTable positions={positionMap} hideUnset />
                </div>
              </>
            ) : (
              <p className="lo-muted">No detailed personal positions published yet.</p>
            )}
          </section>

          <section className="lo-card" id="career">
            <h2>Political career</h2>
            {heldOffices.length === 0 ? (
              <p className="lo-muted">No office record on file.</p>
            ) : (
              <ol className="lo-career-timeline">
                {heldOffices.map((o) => (
                  <li key={`${o.name}-${o.assumedAt.toISOString()}`}>
                    <strong>{o.name}</strong>
                    <span className="lo-muted">
                      {formatRealDate(o.assumedAt)}
                      {o.vacatedAt ? ` – ${formatRealDate(o.vacatedAt)}` : " – present"}
                      {o.reason ? ` · ${o.reason.replaceAll("_", " ")}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="lo-card" id="electoral">
            <h2>Electoral history</h2>
            {raceHistory.length === 0 ? (
              <p className="lo-muted">No candidacies recorded.</p>
            ) : (
              <ul className="lo-agenda-list">
                {raceHistory.map((r) => (
                  <li key={r.electionId} className="lo-agenda-item">
                    <Link href={`/campaign/${r.electionId}`} className="lo-agenda-title">
                      {formatElectionTitle(r.title, null)}
                    </Link>
                    <span className="lo-agenda-detail">
                      {[
                        r.withdrewAt ? "Withdrew" : r.resolvedAt ? "Resolved" : "Active",
                        r.place != null ? `Place ${r.place}` : null,
                        r.votes != null ? `${r.votes} votes` : null,
                        formatRealDate(r.declaredAt),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="lo-card" id="legislative">
            <h2>Legislative record</h2>
            {sponsored.length === 0 ? (
              <p className="lo-muted">No sponsored bills on record.</p>
            ) : (
              <ul className="lo-agenda-list">
                {sponsored.map((b) => (
                  <li key={b.id} className="lo-agenda-item">
                    <span className="lo-agenda-kind">{b.shortCode}</span>
                    <Link href={`/assembly/bills/${b.id}`} className="lo-agenda-title">
                      {b.title}
                    </Link>
                    <span className="lo-agenda-detail">
                      {b.status.replaceAll("_", " ")} · {formatRealDate(b.introducedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="lo-card" id="activity">
            <h2>Public statements</h2>
            {statements.length === 0 ? (
              <p className="lo-muted">No public statements yet.</p>
            ) : (
              <ul className="lo-statement-list">
                {statements.map((s, i) => (
                  <li key={i} style={{ borderLeft: `3px solid ${color}` }}>
                    <p style={{ margin: 0 }}>{s.body}</p>
                    <p className="lo-muted" style={{ margin: "4px 0 0", fontSize: "0.75rem" }}>
                      {formatRealDate(s.createdAt)} · {s.audience}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="lo-profile-secondary" id="relationships">
          <section className="lo-card">
            <h2>Political standing</h2>
            <p className="lo-muted" style={{ fontSize: "0.85rem" }}>
              Public signals only — exact private affinities stay hidden.
            </p>
            {relationshipSignals.length === 0 ? (
              <p className="lo-muted">No established public standing yet.</p>
            ) : (
              <ul className="lo-rel-list">
                {relationshipSignals.map((r) => (
                  <li key={`${r.otherPoliticianId}-${r.direction}`}>
                    <PoliticianIdentity
                      fullName={r.otherName}
                      initials={initialsFromName(r.otherName)}
                      slug={r.otherSlug}
                      portraitUrl={relatedPortraits.get(r.otherPoliticianId) ?? null}
                      size="sm"
                      subtitle={`${relationshipSignalLabel(r.signal)} · ${r.band}${
                        r.direction === "from" ? " toward them" : " toward you"
                      }`}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="lo-card">
            <h2>Endorsements</h2>
            {endorsementRows.length === 0 ? (
              <p className="lo-muted">No public endorsements yet.</p>
            ) : (
              <ul className="lo-rel-list">
                {endorsementRows.map((e) => (
                  <li key={e.fromId}>
                    <PoliticianIdentity
                      fullName={e.fromName}
                      initials={initialsFromName(e.fromName)}
                      slug={e.fromSlug}
                      portraitUrl={relatedPortraits.get(e.fromId) ?? null}
                      size="sm"
                      subtitle={e.statement}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="lo-card">
            <h2>Alliances</h2>
            {alliances.length === 0 ? (
              <p className="lo-muted">No declared alliances.</p>
            ) : (
              <ul className="lo-rel-list">
                {alliances.map((a) => (
                  <li key={a.id}>
                    <PoliticianIdentity
                      fullName={a.name}
                      initials={initialsFromName(a.name)}
                      slug={a.slug}
                      portraitUrl={relatedPortraits.get(a.id) ?? null}
                      size="sm"
                      subtitle={a.label}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
