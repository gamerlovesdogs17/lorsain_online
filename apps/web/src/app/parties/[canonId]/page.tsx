import Link from "next/link";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull } from "@lorsain/db/drizzle";
import { isAdminRole } from "@lorsain/db/services/admin";
import { GameShell } from "@/components/shell/GameShell";
import { PartyActions } from "@/components/parties/PartyActions";
import { PartyLeadershipPanel } from "@/components/parties/PartyLeadershipPanel";
import { PartyPrioritiesPanel } from "@/components/parties/PartyPrioritiesPanel";
import { PartyContestsPanel } from "@/components/parties/PartyContestsPanel";
import { CANON_CONSTITUENCIES } from "@lorsain/content/geography";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { PartyBrandingPanel } from "@/components/parties/PartyBrandingPanel";
import { PartyPlatformPanel } from "@/components/parties/PartyPlatformPanel";
import { FactionJoinButtons } from "@/components/parties/FactionJoinButtons";
import { CaucusPlatformPanel } from "@/components/parties/CaucusPlatformPanel";
import { CaucusActivityPanel } from "@/components/parties/CaucusActivityPanel";
import { listPartyPlatform } from "@lorsain/db/services/party-platform-authoritative";
import { getCaucusActivity } from "@lorsain/db/services/caucus-activity-authoritative";
import { PoliticianIdentity } from "@/components/ui/PoliticianIdentity";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";
import { formatMembershipRole } from "@/lib/format-display";
import { getDb } from "@/lib/db";
import {
  accountOwnership,
  assemblySeats,
  bills,
  parties,
  partyFactions,
  partyMemberships,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import { getPartyById } from "@lorsain/content/parties";
import { getNominationRule, isJoinableParty, roleHasPermission } from "@lorsain/content/party-rules";
import {
  LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT,
  leadershipChallengeEligibilityCopy,
  membersMayChallengeLeadership,
} from "@lorsain/content/leadership-challenge";
import { getMemberChallengeCooldownStatus } from "@lorsain/db/services/leadership-challenge-cooldown";
import { initialsFromName } from "@/lib/slug";
import { partyAssetUrl } from "@/lib/party-images";
import { PartyRepresentationMap } from "@/components/parties/PartyRepresentationMap";
import { PartySectionNav } from "@/components/parties/PartySectionNav";
import { parsePartySection } from "@/components/parties/party-sections";
import { BookmarkToggle } from "@/components/qol/BookmarkToggle";
import { RecordRecentVisit } from "@/components/qol/RecordRecentVisit";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ canonId: string }>;
  searchParams: Promise<{ section?: string }>;
};

const LEADERSHIP_ROLES = ["leader", "deputy", "whip", "spokesperson", "chair", "treasurer"] as const;

export default async function PartyDetailPage({ params, searchParams }: Props) {
  const { canonId } = await params;
  const sp = await searchParams;
  const section = parsePartySection(sp.section);
  const account = await getCurrentAccount().catch(() => null);
  const db = getDb();

  const rows = await db.select().from(parties).where(eq(parties.canonId, canonId)).limit(1);
  const party = rows[0];
  if (!party) notFound();

  const canon = getPartyById(party.canonId);
  const factions = await db.select().from(partyFactions).where(eq(partyFactions.partyId, party.id));

  const memberCountRows = await db
    .select({ id: partyMemberships.id })
    .from(partyMemberships)
    .where(and(eq(partyMemberships.partyId, party.id), isNull(partyMemberships.leftAt)));
  const memberCount = memberCountRows.length;

  const members = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      isNpc: politicians.isNpc,
      role: partyMemberships.role,
      factionId: partyMemberships.factionId,
    })
    .from(partyMemberships)
    .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
    .where(and(eq(partyMemberships.partyId, party.id), isNull(partyMemberships.leftAt)))
    .limit(80);

  let ownedId: string | null = null;
  let isMember = false;
  let myRole: string | null = null;
  if (account) {
    const owned = await db
      .select({ id: politicians.id })
      .from(accountOwnership)
      .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
      .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
      .limit(1);
    ownedId = owned[0]?.id ?? null;
    if (ownedId) {
      // Do not infer membership from the truncated directory list (limit 80) —
      // late joiners would otherwise appear as non-members on large parties.
      const mineRows = await db
        .select({ role: partyMemberships.role })
        .from(partyMemberships)
        .where(
          and(
            eq(partyMemberships.partyId, party.id),
            eq(partyMemberships.politicianId, ownedId),
            isNull(partyMemberships.leftAt),
          ),
        )
        .limit(1);
      isMember = Boolean(mineRows[0]);
      myRole = mineRows[0]?.role ?? null;
    }
  }

  const nomination = canon ? getNominationRule(canon) : null;
  const joinable = canon ? isJoinableParty(canon.id) : false;
  const canBrand =
    Boolean(account && isAdminRole(account.role)) ||
    (myRole ? roleHasPermission(myRole, "manage_branding") : false);
  const logoUrl = partyAssetUrl(party.logoKey);
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const portraitUrls = await getApprovedPortraitUrls(members.map((m) => m.id));
  const partyPlatformRows = await listPartyPlatform(db, party.id);
  const partyPlatformMap: Record<string, number> = {};
  for (const row of partyPlatformRows) partyPlatformMap[row.issueId] = Number(row.position);
  const canEditCaucus =
    Boolean(account && isAdminRole(account.role)) ||
    (myRole
      ? myRole === "leader" ||
        roleHasPermission(myRole, "manage_branding") ||
        roleHasPermission(myRole, "issue_party_comms") ||
        myRole === "whip" ||
        myRole === "spokesperson"
      : false);

  const caucusActivityById = new Map(
    await Promise.all(
      factions.map(async (f) => [f.id, await getCaucusActivity(db, f.id)] as const),
    ),
  );
  let caucusBillOptions: Array<{ id: string; label: string }> = [];
  try {
    const recentBills = await db
      .select({ id: bills.id, title: bills.title, shortCode: bills.shortCode })
      .from(bills)
      .orderBy(desc(bills.introducedAt))
      .limit(12);
    caucusBillOptions = recentBills.map((b) => ({
      id: b.id,
      label: `${b.shortCode} — ${b.title}`.slice(0, 72),
    }));
  } catch {
    caucusBillOptions = [];
  }

  const officialByRole = new Map(members.filter((m) => LEADERSHIP_ROLES.includes(m.role as (typeof LEADERSHIP_ROLES)[number])).map((m) => [m.role, m]));

  const seatRows = await db
    .select({
      constituencyId: assemblySeats.constituencyId,
    })
    .from(assemblySeats)
    .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
    .innerJoin(
      partyMemberships,
      and(
        eq(partyMemberships.politicianId, politicians.id),
        eq(partyMemberships.partyId, party.id),
        isNull(partyMemberships.leftAt),
      ),
    )
    .where(isNull(assemblySeats.vacatedAt));
  const seatsByConstituency: Record<string, number> = {};
  for (const row of seatRows) {
    if (!row.constituencyId) continue;
    seatsByConstituency[row.constituencyId] = (seatsByConstituency[row.constituencyId] ?? 0) + 1;
  }

  const challengeCooldown = joinable
    ? await getMemberChallengeCooldownStatus(db, party.id)
    : {
        hoursConfigured: LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT,
        remainingMs: 0,
        disabled: false,
        blocked: false,
      };

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={shellPlayer}>
      <RecordRecentVisit
        kind="party"
        id={party.id}
        label={party.name}
        href={`/parties/${party.canonId}`}
      />
      <header
        className="lo-party-dossier-header"
        style={{ ["--party-color" as string]: party.colorHex }}
      >
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" width={88} height={88} className="lo-party-dossier-logo" />
        ) : (
          <div className="lo-party-dossier-mark" style={{ background: party.colorHex }}>
            {party.shortName.slice(0, 3)}
          </div>
        )}
        <div className="lo-party-dossier-main">
          <p className="lo-eyebrow" style={{ color: party.colorHex }}>
            {party.shortName}
          </p>
          <h1>{party.name}</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            {party.assemblySeats} Assembly seats · {memberCount} active members
            {nomination ? ` · ${nomination.label}` : ""}
          </p>
          <p className="lo-muted" style={{ margin: "8px 0 0", maxWidth: "62ch" }}>
            {party.description?.trim() ||
              canon?.position ||
              "Political organization of the Republic of Terena."}
          </p>
        </div>
        <div className="lo-party-dossier-actions">
          <BookmarkToggle
            kind="party"
            id={party.id}
            label={party.name}
            href={`/parties/${party.canonId}`}
            meta={party.shortName}
          />
          {joinable ? (
            <PartyActions partyId={party.id} isMember={isMember} canJoin={Boolean(ownedId)} />
          ) : (
            <p className="lo-muted" style={{ margin: 0, maxWidth: "28ch" }}>
              Independents are not a joinable membership party.
            </p>
          )}
          <Link href="/parties" className="lo-btn lo-btn-ghost lo-btn-compact">
            All parties
          </Link>
        </div>
      </header>

      <Suspense fallback={null}>
        <PartySectionNav showManagement={canBrand} showCaucuses={factions.length > 0} />
      </Suspense>

      <div className="lo-party-section-body">
        {section === "overview" ? (
          <div className="lo-party-layout lo-party-hq">
            <div className="lo-party-primary">
              <section className="lo-card lo-party-hq-lead">
                <h2>Who leads this party</h2>
                <p className="lo-muted" style={{ marginTop: 0 }}>
                  Recognizable political personalities — not just offices. Ordinary members can join
                  caucuses, support priorities, and pursue leadership when contests open.
                </p>
                <div className="lo-leadership-grid">
                  {(["leader", "deputy"] as const).map((role) => {
                    const m = officialByRole.get(role);
                    return (
                      <div key={role} className="lo-leadership-slot">
                        <p className="lo-label">{formatMembershipRole(role)}</p>
                        {m ? (
                          <PoliticianIdentity
                            fullName={m.fullName}
                            initials={initialsFromName(m.fullName)}
                            slug={m.slug}
                            partyColor={party.colorHex}
                            portraitUrl={portraitUrls.get(m.id) ?? null}
                            size="lg"
                            variant="row"
                            office={formatMembershipRole(role)}
                            subtitle={m.isNpc ? "NPC" : "Player"}
                          />
                        ) : (
                          <p className="lo-muted" style={{ margin: 0 }}>
                            Vacant
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="lo-muted" style={{ marginTop: 12 }}>
                  <Link href={`?section=leadership`}>Full leadership &amp; contests →</Link>
                  {factions.length ? (
                    <>
                      {" · "}
                      <Link href={`?section=caucuses`}>Caucuses ({factions.length}) →</Link>
                    </>
                  ) : null}
                </p>
              </section>
              <section className="lo-card">
                <h2>Organization</h2>
                <dl className="lo-dl">
                  <div>
                    <dt>Abbreviation</dt>
                    <dd>{party.shortName}</dd>
                  </div>
                  <div>
                    <dt>Assembly seats</dt>
                    <dd className="lo-tabular">{party.assemblySeats}</dd>
                  </div>
                  <div>
                    <dt>Active members</dt>
                    <dd className="lo-tabular">{members.length}</dd>
                  </div>
                  <div>
                    <dt>Nomination</dt>
                    <dd>{nomination?.label ?? "—"}</dd>
                  </div>
                </dl>
              </section>
            </div>
            <aside className="lo-party-secondary">
              <PartyPlatformPanel partyId={party.id} canEdit={false} />
            </aside>
          </div>
        ) : null}

        {section === "leadership" ? (
          <>
            <section className="lo-card">
              <h2>Leadership offices</h2>
              <div className="lo-leadership-grid">
                {LEADERSHIP_ROLES.map((role) => {
                  const m = officialByRole.get(role);
                  return (
                    <div key={role} className="lo-leadership-slot">
                      <p className="lo-label">{formatMembershipRole(role)}</p>
                      {m ? (
                        <PoliticianIdentity
                          fullName={m.fullName}
                          initials={initialsFromName(m.fullName)}
                          slug={m.slug}
                          partyColor={party.colorHex}
                          portraitUrl={portraitUrls.get(m.id) ?? null}
                          size="lg"
                          subtitle={m.isNpc ? "NPC" : "Player"}
                        />
                      ) : (
                        <p className="lo-muted" style={{ margin: 0 }}>
                          Vacant
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
            {joinable ? (
              <PartyLeadershipPanel
                partyId={party.id}
                myRole={myRole}
                members={members.map((m) => ({
                  id: m.id,
                  fullName: m.fullName,
                  role: m.role,
                  isNpc: m.isNpc,
                }))}
                nominationLabel={nomination?.label ?? "Not set"}
                challengeCopy={
                  canon
                    ? leadershipChallengeEligibilityCopy(canon, challengeCooldown.hoursConfigured)
                    : "Leadership contest rules follow this party's constitution."
                }
                memberChallengeAllowed={canon ? membersMayChallengeLeadership(canon) : false}
                cooldownRemainingMs={challengeCooldown.remainingMs}
                cooldownHoursConfigured={challengeCooldown.hoursConfigured}
              />
            ) : null}
            {joinable ? (
              <PartyContestsPanel partyId={party.id} myPoliticianId={ownedId} isMember={isMember} />
            ) : null}
          </>
        ) : null}

        {section === "platform" ? <PartyPlatformPanel partyId={party.id} canEdit={canBrand} /> : null}

        {section === "elections" ? (
          <>
            <PartyPrioritiesPanel
              partyId={party.id}
              canEdit={Boolean(myRole && ["leader", "whip", "floor_leader"].includes(myRole))}
              initial={await (async () => {
                const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
                const meta = ws?.metadata;
                if (!meta || typeof meta !== "object") return [];
                const map = (meta as Record<string, unknown>).partyElectoralPriorities;
                if (!map || typeof map !== "object") return [];
                const entry = (map as Record<string, unknown>)[party.id];
                if (!entry || typeof entry !== "object") return [];
                const priorities = (entry as { priorities?: unknown }).priorities;
                if (!Array.isArray(priorities)) return [];
                return priorities
                  .filter(
                    (p): p is { constituencyId: string; weight: number; note?: string } =>
                      Boolean(p) &&
                      typeof p === "object" &&
                      typeof (p as { constituencyId?: unknown }).constituencyId === "string" &&
                      typeof (p as { weight?: unknown }).weight === "number",
                  )
                  .map((p) => ({
                    constituencyId: p.constituencyId,
                    weight: p.weight,
                    note: typeof p.note === "string" ? p.note : undefined,
                  }));
              })()}
              constituencyOptions={CANON_CONSTITUENCIES.map((c) => ({
                id: c.id,
                label: constituencyDisplayName(c.id) ?? c.name,
              }))}
            />
            <section className="lo-card">
              <h2>Assembly representation</h2>
              <p className="lo-muted">
                Metric: current Assembly seats held by {party.name} ({party.assemblySeats}). This is
                chamber representation, not polling or election results.
              </p>
              <div className="lo-campaign-map-wrap">
                <PartyRepresentationMap
                  partyName={party.name}
                  partyColor={party.colorHex}
                  seatsByConstituency={seatsByConstituency}
                  totalSeats={party.assemblySeats}
                />
              </div>
            </section>
          </>
        ) : null}

        {section === "caucuses" && factions.length > 0 ? (
          <section className="lo-card">
            <h2>Factions and caucuses</h2>
            <p className="lo-muted">
              Caucus platforms and recommendations soft-bias affiliated NPC legislators. They do not
              cast human votes or grant constitutional powers.
            </p>
            {isMember ? (
              <FactionJoinButtons factions={factions.map((f) => ({ id: f.id, name: f.name }))} />
            ) : null}
            <ul className="lo-faction-list">
              {factions.map((f) => {
                const count = members.filter((m) => m.factionId === f.id).length;
                const leaders = members.filter(
                  (m) =>
                    m.factionId === f.id &&
                    LEADERSHIP_ROLES.includes(m.role as (typeof LEADERSHIP_ROLES)[number]),
                );
                const activity = caucusActivityById.get(f.id);
                return (
                  <li key={f.id}>
                    <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                      {leaders[0] ? (
                        <PoliticianIdentity
                          fullName={leaders[0].fullName}
                          initials={initialsFromName(leaders[0].fullName)}
                          slug={leaders[0].slug}
                          partyColor={party.colorHex}
                          portraitUrl={portraitUrls.get(leaders[0].id) ?? null}
                          size="md"
                        />
                      ) : null}
                      <div style={{ flex: 1 }}>
                        <strong>{f.name}</strong>
                        <span className="lo-muted">
                          {" "}
                          · {count} member{count === 1 ? "" : "s"}
                          {f.share != null ? ` · listed share ${f.share}%` : ""}
                          {f.description ? ` · ${f.description}` : ""}
                        </span>
                        <CaucusPlatformPanel
                          factionId={f.id}
                          factionName={f.name}
                          canEdit={canEditCaucus}
                          partyPlatform={partyPlatformMap}
                        />
                        <CaucusActivityPanel
                          factionId={f.id}
                          factionName={f.name}
                          canManage={canEditCaucus}
                          billOptions={caucusBillOptions}
                          initialStance={activity?.legislativeRec?.stance ?? "watch"}
                          initialBillId={activity?.legislativeRec?.billId ?? null}
                          initialNote={activity?.legislativeRec?.note ?? null}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {section === "members" ? (
          <section className="lo-card">
            <h2>Membership</h2>
            {members.length === 0 ? (
              <p className="lo-muted">No active members yet.</p>
            ) : (
              <ul className="lo-rel-list">
                {members.map((m) => (
                  <li key={m.id}>
                    <PoliticianIdentity
                      fullName={m.fullName}
                      initials={initialsFromName(m.fullName)}
                      slug={m.slug}
                      partyColor={party.colorHex}
                      portraitUrl={portraitUrls.get(m.id) ?? null}
                      size="sm"
                      subtitle={`${formatMembershipRole(m.role)}${m.isNpc ? " · NPC" : " · player"}`}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {section === "management" && canBrand ? (
          <PartyBrandingPanel
            partyId={party.id}
            colorHex={party.colorHex}
            description={party.description}
            canEdit={canBrand}
          />
        ) : null}
      </div>
    </GameShell>
  );
}
