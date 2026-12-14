import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount, destroySession } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import {
  accountOwnership,
  assemblySeats,
  bills,
  candidacies,
  electionWindows,
  elections,
  messages,
  notifications,
  parties,
  partyMemberships,
  politicalEndorsements,
  politicianPolicyPositions,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import {
  formatGameDate,
  daysBetween,
  ORGANIZING_ACTIONS,
  standingRecognitionScore,
  INTEREST_GROUPS,
} from "@lorsain/sim-core";
import { getPoliticalStanding } from "@lorsain/db/services/political-organizing-authoritative";
import { listInterestGroupEndorsements } from "@lorsain/db/services/interest-group-runtime-authoritative";
import {
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";
import { getShellPlayer } from "@/lib/owned-politician";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { formatElectionTitle, humanizeInternalToken } from "@/lib/display-names";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { deriveStatus } from "@/lib/elections";
import { getAgendaExecutiveBlock } from "@/lib/executive";
import { TerenaGuide } from "@/components/onboarding/TerenaGuide";
import { BeginnerTutorial } from "@/components/onboarding/BeginnerTutorial";
import { FirstStepsChecklist } from "@/components/onboarding/FirstStepsChecklist";
import { HelpTip } from "@/components/onboarding/HelpTip";
import { RecentAndBookmarks } from "@/components/qol/RecentAndBookmarks";
import { getPublicWorldStatus } from "@/lib/world-status";
import { ensureActionAllowance } from "@/lib/elections";
import {
  engagementOpportunities,
  resolveAgendaRole,
  roleLabel,
} from "@/lib/agenda-engagement";
import { buildPoliticalDigest } from "@/lib/political-digest";
import {
  AgendaDueItem,
  agendaUrgencyFromFlags,
} from "@/components/agenda/AgendaDueItem";
import { PoliticalDesk } from "@/components/agenda/PoliticalDesk";
import { OrganizingPanel } from "@/components/agenda/OrganizingPanel";
import { InterestGroupsPanel } from "@/components/agenda/InterestGroupsPanel";

export const dynamic = "force-dynamic";

async function signOut() {
  "use server";
  await destroySession();
  redirect("/");
}

type AgendaItem = {
  kind: string;
  title: string;
  detail: string;
  href?: string;
  urgent?: boolean;
};

export default async function AgendaPage() {
  let account = null as Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch {
    account = null;
  }
  if (!account) redirect("/login");

  const db = getDb();
  const ws = await db.select().from(worldState).limit(1);
  const gameDate = ws[0]?.gameDate ?? SCENARIO_START_DATE;

  let owned: {
    id: string;
    fullName: string;
    slug: string;
    homeConstituencyId: string | null;
  } | null = null;
  try {
    const rows = await db
      .select({
        id: politicians.id,
        fullName: politicians.fullName,
        slug: politicians.slug,
        homeConstituencyId: politicians.homeConstituencyId,
      })
      .from(accountOwnership)
      .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
      .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
      .limit(1);
    owned = rows[0] ?? null;
  } catch {
    owned = null;
  }

  const unread =
    owned != null
      ? await db
          .select({ id: messages.id, subject: messages.subject, sentAt: messages.sentAt })
          .from(messages)
          .where(and(eq(messages.recipientId, owned.id), isNull(messages.readAt)))
          .orderBy(desc(messages.sentAt))
          .limit(8)
      : [];

  const recentNotes = await db
    .select({ id: notifications.id, type: notifications.type, payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.accountId, account.id), isNull(notifications.readAt)))
    .orderBy(desc(notifications.createdAt))
    .limit(8);

  const openElections = await db
    .select({
      id: elections.id,
      constituencyId: elections.constituencyId,
      title: electionWindows.title,
      filingOpensAt: electionWindows.filingOpensAt,
      filingClosesAt: electionWindows.filingClosesAt,
      campaignOpensAt: electionWindows.campaignOpensAt,
      campaignClosesAt: electionWindows.campaignClosesAt,
      votingOpensAt: electionWindows.votingOpensAt,
      votingClosesAt: electionWindows.votingClosesAt,
      resolvedAt: elections.resolvedAt,
    })
    .from(elections)
    .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
    .where(isNull(elections.resolvedAt))
    .limit(8);

  let partyId: string | null = null;
  let partyName: string | null = null;
  let partyShort: string | null = null;
  let partyColor: string | null = null;
  let myCandidacies: { electionId: string; title: string; constituencyId: string | null }[] = [];
  let endorsementsIn = 0;
  let seatLabel: string | null = null;
  let openVotes: { id: string; title: string; shortCode: string }[] = [];
  const legExtra: AgendaItem[] = [];
  let executiveBlock: Awaited<ReturnType<typeof getAgendaExecutiveBlock>> = null;

  if (owned) {
    const mem = await db
      .select({
        partyId: parties.id,
        name: parties.name,
        short: parties.shortName,
        color: parties.colorHex,
      })
      .from(partyMemberships)
      .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
      .where(and(eq(partyMemberships.politicianId, owned.id), isNull(partyMemberships.leftAt)))
      .limit(1);
    partyId = mem[0]?.partyId ?? null;
    partyName = mem[0]?.name ?? null;
    partyShort = mem[0]?.short ?? null;
    partyColor = mem[0]?.color ?? null;

    const cands = await db
      .select({
        electionId: candidacies.electionId,
        title: electionWindows.title,
        constituencyId: elections.constituencyId,
      })
      .from(candidacies)
      .innerJoin(electionWindows, eq(candidacies.electionId, electionWindows.electionId))
      .innerJoin(elections, eq(candidacies.electionId, elections.id))
      .where(and(eq(candidacies.politicianId, owned.id), isNull(candidacies.withdrewAt)))
      .limit(5);
    myCandidacies = cands;

    const endo = await db
      .select({ id: politicalEndorsements.id })
      .from(politicalEndorsements)
      .where(
        and(
          eq(politicalEndorsements.toPoliticianId, owned.id),
          isNull(politicalEndorsements.withdrawnAt),
        ),
      )
      .limit(20);
    endorsementsIn = endo.length;

    const seat = await db
      .select({
        seatId: assemblySeats.id,
        constituencyId: assemblySeats.constituencyId,
      })
      .from(assemblySeats)
      .where(and(eq(assemblySeats.politicianId, owned.id), isNull(assemblySeats.vacatedAt)))
      .limit(1);
    if (seat[0]) {
      seatLabel = constituencyDisplayName(seat[0].constituencyId) || "Assembly seat";
    }

    openVotes = await db
      .select({ id: bills.id, title: bills.title, shortCode: bills.shortCode })
      .from(bills)
      .where(eq(bills.status, "voting"))
      .limit(6);

    const returned = await db
      .select({ id: bills.id, title: bills.title, shortCode: bills.shortCode })
      .from(bills)
      .where(eq(bills.status, "returned"))
      .limit(4);
    for (const r of returned) {
      legExtra.push({
        kind: "Override opportunity",
        title: `${r.shortCode}: ${r.title}`,
        detail: "Returned by the President  -  constitutional override may be opened",
        href: `/assembly/bills/${r.id}`,
        urgent: true,
      });
    }

    const floor = await db
      .select({ id: bills.id, title: bills.title, shortCode: bills.shortCode })
      .from(bills)
      .where(eq(bills.status, "floor"))
      .limit(4);
    for (const f of floor) {
      legExtra.push({
        kind: "Legislative opportunity",
        title: `${f.shortCode}: ${f.title}`,
        detail: "On the floor  -  debate, amend, or schedule a vote",
        href: `/assembly/bills/${f.id}`,
      });
    }

    try {
      executiveBlock = await getAgendaExecutiveBlock(owned.id);
    } catch {
      executiveBlock = null;
    }
    if (executiveBlock) {
      for (const b of executiveBlock.pendingBills) {
        legExtra.push({
          kind: "Presidential signature",
          title: `${b.shortCode}: ${b.title}`,
          detail: "Awaiting the President's hand",
          href: `/assembly/bills/${b.id}`,
          urgent: true,
        });
      }
      for (const c of executiveBlock.openCensure) {
        legExtra.push({
          kind: "Ministerial censure",
          title: c.rationale?.trim() || "Individual censure in the Assembly",
          detail: c.status === "voting" ? "Division open" : "Tabled",
          href: "/executive/cabinet",
          urgent: true,
        });
      }
    }
  }

  const daysToAssembly = daysBetween(gameDate, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(gameDate, NEXT_PRESIDENTIAL_ELECTION);
  const homeLabel = owned?.homeConstituencyId
    ? constituencyDisplayName(owned.homeConstituencyId)
    : null;
  const shellPlayer = await getShellPlayer(account.id, account.username);
  const worldSnap = await getPublicWorldStatus().catch(() => null);
  const worldStatus = worldSnap?.status ?? null;

  let hasPositions = false;
  if (owned) {
    const pos = await db
      .select({ id: politicianPolicyPositions.id })
      .from(politicianPolicyPositions)
      .where(eq(politicianPolicyPositions.politicianId, owned.id))
      .limit(1);
    hasPositions = Boolean(pos[0]);
  }

  const firstSteps = [
    {
      id: "create",
      label: "Create your politician",
      href: "/create",
      done: Boolean(owned),
    },
    {
      id: "positions",
      label: "Establish political positions",
      href: owned ? `/politicians/${owned.slug}/settings` : "/create",
      done: hasPositions,
    },
    {
      id: "party",
      label: partyName
        ? `Party chosen (${partyShort ?? partyName})`
        : "Choose a party or remain independent",
      href: "/parties",
      // Membership is authoritative; independents clear this after setting positions.
      done: Boolean(partyName) || (Boolean(owned) && hasPositions),
    },
    {
      id: "home",
      label: "Explore your constituency",
      href: owned?.homeConstituencyId ? `/politicians/${owned.slug}#home` : "/create",
      done: Boolean(owned?.homeConstituencyId),
    },
    {
      id: "elections",
      label: "Review available elections",
      href: "/elections",
      done: myCandidacies.length > 0 || Boolean(owned && openElections.length > 0),
    },
    {
      id: "actions",
      label: "Understand your political action allowance",
      href: "/help#actions",
      done: Boolean(owned),
    },
  ];

  const items: AgendaItem[] = [];
  for (const m of unread) {
    items.push({
      kind: "Correspondence",
      title: m.subject?.trim() || "Political message",
      detail: "Unread",
      href: "/messages",
      urgent: true,
    });
  }
  for (const v of openVotes) {
    items.push({
      kind: "Legislative vote",
      title: `${v.shortCode}: ${v.title}`,
      detail: "Floor vote open  -  cast your vote",
      href: `/assembly/bills/${v.id}`,
      urgent: true,
    });
  }
  items.push(...legExtra);
  for (const c of myCandidacies) {
    items.push({
      kind: "Campaign",
      title: formatElectionTitle(c.title, c.constituencyId),
      detail: "Active candidacy",
      href: `/campaign/${c.electionId}`,
      urgent: true,
    });
  }
  const homeRaceItems: AgendaItem[] = [];
  const otherRaceItems: AgendaItem[] = [];
  let nationalOpen = 0;
  for (const e of openElections) {
    // Hide internal integrity/harness fixtures from the player agenda.
    if (/integrity fixture|dual.?worker|fail-write|fail-claim/i.test(e.title)) continue;
    const status = deriveStatus({
      electionId: e.id,
      filingOpensAt: e.filingOpensAt,
      filingClosesAt: e.filingClosesAt,
      campaignOpensAt: e.campaignOpensAt,
      campaignClosesAt: e.campaignClosesAt,
      votingOpensAt: e.votingOpensAt,
      votingClosesAt: e.votingClosesAt,
      title: e.title,
      seats: 1,
    });
    const place = e.constituencyId ? constituencyDisplayName(e.constituencyId) : null;
    const isHome = Boolean(
      owned?.homeConstituencyId && e.constituencyId === owned.homeConstituencyId,
    );
    const entry: AgendaItem = {
      kind: "Election",
      title: formatElectionTitle(e.title, e.constituencyId),
      detail: `${status.replaceAll("_", " ")}${place ? ` · ${place}` : ""}`,
      href: `/campaign/${e.id}`,
      urgent: status === "campaign" || status === "filing" || status === "voting",
    };
    nationalOpen += 1;
    if (isHome) homeRaceItems.push(entry);
    else otherRaceItems.push(entry);
  }
  items.push(...homeRaceItems);
  if (nationalOpen > 3) {
    items.push({
      kind: "Election",
      title: "National Assembly election",
      detail: `${nationalOpen} constituency races open  -  open the electoral calendar`,
      href: "/elections",
      urgent: true,
    });
  } else {
    items.push(...otherRaceItems);
  }
  if (endorsementsIn > 0) {
    items.push({
      kind: "Endorsements",
      title: `${endorsementsIn} active endorsement${endorsementsIn === 1 ? "" : "s"}`,
      detail: "Support received",
      href: owned ? `/politicians/${owned.slug}` : undefined,
    });
  }
  for (const n of recentNotes.slice(0, 4)) {
    items.push({
      kind: "Notice",
      title: humanizeInternalToken(n.type),
      detail: "Unread notification",
    });
  }
  if (!owned) {
    items.push({
      kind: "Opportunity",
      title: "Enter public life",
      detail: "Create a politician to join parties, campaigns, and the Assembly",
      href: "/create",
      urgent: true,
    });
  }

  const decisions = items.filter((i) => i.urgent);
  const rest = items.filter((i) => !i.urgent);
  let actionsRemaining: number | null = null;
  let actionsGranted: number | null = null;
  if (owned) {
    try {
      const allowance = await ensureActionAllowance(owned.id);
      actionsGranted = allowance.granted;
      actionsRemaining = Math.max(0, allowance.granted - allowance.spent);
    } catch {
      actionsRemaining = null;
    }
  }

  const agendaRole = resolveAgendaRole({
    hasPolitician: Boolean(owned),
    hasSeat: Boolean(seatLabel),
    isPresident: Boolean(executiveBlock?.office.isPresident),
    isMinister: Boolean(executiveBlock?.office.minister),
    hasActiveCandidacy: myCandidacies.length > 0,
  });
  const roleHints: string[] = [roleLabel(agendaRole)];
  if (executiveBlock?.office.isPresident) roleHints.push("President");
  else if (executiveBlock?.office.minister) roleHints.push(executiveBlock.office.minister.portfolioName);
  if (seatLabel) roleHints.push(`Assembly · ${seatLabel}`);
  if (partyName) roleHints.push(partyName);

  const opportunities = engagementOpportunities({
    role: agendaRole,
    partyHref: "/parties",
    profileHref: owned ? `/politicians/${owned.slug}` : null,
    campaignHref: myCandidacies[0] ? `/campaign/${myCandidacies[0].electionId}` : "/elections",
    actionsRemaining,
    openVotes: openVotes.length,
    pendingSignatures: executiveBlock?.pendingBills.length ?? 0,
  });

  const politicalStanding = owned ? await getPoliticalStanding(db, owned.id).catch(() => null) : null;
  const igEndorsements = owned
    ? await listInterestGroupEndorsements(db, owned.id).catch(() => [])
    : [];
  const showOrganizing =
    Boolean(owned) &&
    (agendaRole === "unelected" || agendaRole === "candidate" || agendaRole === "assembly");

  const electionItems = items.filter((i) => i.kind === "Election" || i.kind === "Candidacy");
  const legislativeItems = items.filter(
    (i) =>
      i.kind === "Vote" ||
      i.kind === "Legislation" ||
      i.kind === "Legislative vote" ||
      i.kind.toLowerCase().includes("bill") ||
      i.kind.toLowerCase().includes("legislative") ||
      i.kind.toLowerCase().includes("override") ||
      i.kind.toLowerCase().includes("presidential"),
  );
  const otherPending = decisions.filter(
    (i) => !electionItems.includes(i) && !legislativeItems.includes(i),
  );
  const politicalDigest = owned
    ? await buildPoliticalDigest(db, {
        limit: 6,
        partyId,
        partyName,
        politicianId: owned.id,
        constituencyId: owned.homeConstituencyId,
        actionsRemaining,
      }).catch(() => [])
    : [];

  const developments = [
    ...politicalDigest.map((d) => ({
      kind: d.kind,
      title: d.title,
      detail: d.detail,
      href: d.href,
    })),
    ...unread.map((m) => ({
      kind: "Correspondence",
      title: m.subject?.trim() || "Political message",
      detail: "Arrived while you were away",
      href: "/messages",
    })),
    ...recentNotes.slice(0, 3).map((n) => ({
      kind: "Notice",
      title: humanizeInternalToken(n.type),
      detail: "Unread political notice",
      href: "/notifications",
    })),
  ];
  const featuredOpportunity = opportunities.find((o) => o.priority === "high") ?? opportunities[0] ?? null;

  function renderList(list: AgendaItem[], empty: string) {
    if (!list.length) return <p className="lo-agenda-empty">{empty}</p>;
    return (
      <ul className="lo-agenda-list">
        {list.map((item, i) => (
          <AgendaDueItem
            key={`${item.kind}-${item.title}-${i}`}
            kind={item.kind}
            title={item.title}
            detail={item.detail}
            href={item.href}
            urgency={agendaUrgencyFromFlags(item.urgent)}
          />
        ))}
      </ul>
    );
  }

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)} player={shellPlayer}>
      {owned ? <BeginnerTutorial auto /> : null}

      {openVotes.length > 0 ? (
        <div className="lo-deadline-alert" role="status">
          {openVotes.length} floor vote{openVotes.length === 1 ? "" : "s"} need your attention.{" "}
          <Link href={`/assembly/bills/${openVotes[0]!.id}`}>{openVotes[0]!.shortCode}</Link>
          {openVotes.length > 1 ? " and others" : ""}.
        </div>
      ) : null}

      {worldStatus === "awaiting_launch" || worldStatus === "paused" ? (
        <div className="lo-deadline-alert" role="status">
          <strong>
            {worldStatus === "awaiting_launch" ? "World awaiting launch" : "World paused"}
          </strong>
          {" — "}
          You can prepare politics; competitive ballots stay suspended.{" "}
          <Link href="/help#paused-world">What you can do before launch</Link>
        </div>
      ) : null}

      <div className="lo-agenda-command">
        {owned ? (
          <PoliticalDesk
            name={owned.fullName}
            roleHints={roleHints}
            actionsRemaining={actionsRemaining}
            actionsGranted={actionsGranted}
            urgentCount={decisions.length}
            opportunityCount={opportunities.length}
            recognitionScore={
              politicalStanding ? standingRecognitionScore(politicalStanding) : null
            }
            profileHref={`/politicians/${owned.slug}`}
            links={[
              ...(myCandidacies[0]
                ? [{ href: `/campaign/${myCandidacies[0].electionId}`, label: "Campaign desk" }]
                : []),
              ...(executiveBlock
                ? [
                    {
                      href: executiveBlock.office.isPresident
                        ? "/executive"
                        : `/executive/ministry/${executiveBlock.office.minister?.portfolioId ?? "finance"}`,
                      label: executiveBlock.office.isPresident ? "Presidential office" : "Ministry desk",
                    },
                  ]
                : []),
              { href: "/news", label: "Chronicle" },
              { href: "/messages", label: `Messages${unread.length ? ` (${unread.length})` : ""}` },
            ]}
          />
        ) : (
          <section className="lo-card" style={{ marginBottom: 12 }}>
            <p className="lo-eyebrow">Agenda</p>
            <h1 style={{ margin: "0 0 8px", fontFamily: "var(--font-serif)" }}>{account.username}</h1>
            <Link href="/create" className="lo-btn lo-btn-primary lo-btn-compact">
              Create politician
            </Link>
          </section>
        )}

        <div className="lo-agenda-grid lo-agenda-grid-command">
          <section className="lo-agenda-main">
            {featuredOpportunity ? (
              <section className="lo-card lo-agenda-featured" style={{ marginBottom: 12 }}>
                <p className="lo-eyebrow">Most relevant now</p>
                <h2 className="lo-agenda-heading" style={{ marginBottom: 6 }}>
                  {featuredOpportunity.title}
                </h2>
                <p className="lo-agenda-panel-lead" style={{ marginTop: 0 }}>
                  {featuredOpportunity.detail}
                </p>
                <div className="lo-agenda-actions">
                  <Link href={featuredOpportunity.href} className="lo-btn lo-btn-primary lo-btn-compact">
                    Take this action
                  </Link>
                  <Link href="/news" className="lo-btn lo-btn-ghost lo-btn-compact">
                    Read the Chronicle
                  </Link>
                </div>
              </section>
            ) : null}

            <section className="lo-card" style={{ marginBottom: 12 }}>
              <h2 className="lo-agenda-heading">Recommended next actions</h2>
              <p className="lo-agenda-panel-lead">
                For {roleLabel(agendaRole).toLowerCase()}
                {homeLabel ? ` · ${homeLabel}` : ""}.{" "}
                <HelpTip href="/help#actions" hrefLabel="Action allowances">
                  Suggestions use your role, remaining actions, and public standing — they never run
                  actions automatically.
                </HelpTip>
              </p>
              {opportunities.filter((op) => op.id !== featuredOpportunity?.id).length === 0 ? (
                <p className="lo-agenda-empty">No additional suggestions right now.</p>
              ) : (
                <ul className="lo-agenda-list">
                  {opportunities
                    .filter((op) => op.id !== featuredOpportunity?.id)
                    .slice(0, 4)
                    .map((op) => (
                    <AgendaDueItem
                      key={op.id}
                      kind="Opportunity"
                      title={op.title}
                      detail={op.detail}
                      href={op.href}
                      urgency={op.priority === "high" ? "now" : "soon"}
                    />
                  ))}
                </ul>
              )}
            </section>

            {showOrganizing && politicalStanding ? (
              <OrganizingPanel
                actions={ORGANIZING_ACTIONS.map((a) => ({
                  id: a.id,
                  label: a.label,
                  description: a.description,
                  apCost: a.apCost,
                  requiresParty: a.requiresParty,
                  requiresAllyTarget: a.requiresAllyTarget,
                }))}
                standing={politicalStanding}
                recognitionScore={standingRecognitionScore(politicalStanding)}
                hasParty={Boolean(partyName)}
              />
            ) : null}

            {(decisions.length > 0 || otherPending.length > 0) && (
              <section className="lo-card" style={{ marginBottom: 12 }}>
                <h2 className="lo-agenda-heading">Urgent responsibilities</h2>
                {renderList(
                  [
                    ...otherPending,
                    ...decisions.filter(
                      (d) => legislativeItems.includes(d) || electionItems.includes(d),
                    ),
                  ].slice(0, 6),
                  "Nothing urgent right now.",
                )}
              </section>
            )}

            <section className="lo-card" style={{ marginBottom: 12 }}>
              <h2 className="lo-agenda-heading">Since you were away</h2>
              <p className="lo-agenda-panel-lead">
                Public political continuity from the living republic — not internal simulation
                counters. Open the Chronicle for the full newspaper edition.
              </p>
              {developments.length === 0 ? (
                <p className="lo-agenda-empty">
                  No new public developments tied to your politics yet. Check the{" "}
                  <Link href="/news">Chronicle</Link> for the national edition.
                </p>
              ) : (
                renderList(
                  developments.slice(0, 6).map((d) => ({
                    kind: d.kind,
                    title: d.title,
                    detail: d.detail,
                    href: d.href,
                    urgent: d.kind === "Correspondence",
                  })),
                  "No unread developments.",
                )
              )}
              <p style={{ margin: "10px 0 0", fontSize: "0.85rem" }}>
                <Link href="/news">Open Chronicle →</Link>
              </p>
            </section>

            {executiveBlock ? (
              <section className="lo-card" style={{ marginBottom: 12 }}>
                <h2 className="lo-agenda-heading">Executive responsibilities</h2>
                <p className="lo-agenda-panel-lead">
                  {executiveBlock.office.isPresident
                    ? "Office of the President"
                    : (executiveBlock.office.minister?.portfolioName ?? "Ministerial office")}
                </p>
                {executiveBlock.office.isPresident ? (
                  <p className="lo-agenda-meta">
                    {executiveBlock.pendingBills.length} bill
                    {executiveBlock.pendingBills.length === 1 ? "" : "s"} awaiting signature
                    {executiveBlock.vacant > 0
                      ? ` · ${executiveBlock.vacant} vacant portfolios`
                      : ""}
                  </p>
                ) : (
                  <p className="lo-agenda-meta">
                    {executiveBlock.openCensure.length > 0
                      ? "Censure motion touches this portfolio"
                      : "No open censure against this portfolio"}
                  </p>
                )}
                <div className="lo-agenda-actions">
                  <Link
                    href={
                      executiveBlock.office.isPresident
                        ? "/executive"
                        : `/executive/ministry/${executiveBlock.office.minister?.portfolioId ?? "finance"}`
                    }
                    className="lo-btn lo-btn-primary lo-btn-compact"
                  >
                    Open desk
                  </Link>
                  <Link href="/executive/cabinet" className="lo-btn lo-btn-ghost lo-btn-compact">
                    Cabinet
                  </Link>
                </div>
              </section>
            ) : null}

            <details className="lo-card lo-agenda-more" style={{ marginBottom: 12 }}>
              <summary className="lo-agenda-heading">More responsibilities & deadlines</summary>
              <section style={{ marginTop: 12 }}>
                <h3 className="lo-agenda-heading">Electoral deadlines & races</h3>
                {renderList(electionItems, "No open electoral items for you.")}
              </section>
              {seatLabel || legislativeItems.length ? (
                <section style={{ marginTop: 12 }}>
                  <h3 className="lo-agenda-heading">Legislative responsibilities</h3>
                  {renderList(legislativeItems, "No open legislative business for your seat.")}
                </section>
              ) : null}
              <section style={{ marginTop: 12 }}>
                <h3 className="lo-agenda-heading">Communications & notices</h3>
                {unread.length === 0 && recentNotes.length === 0 ? (
                  <p className="lo-agenda-empty">No unread messages or notices.</p>
                ) : (
                  <ul className="lo-agenda-list">
                    {unread.map((m) => (
                      <AgendaDueItem
                        key={m.id}
                        kind="Message"
                        title={m.subject?.trim() || "Untitled message"}
                        detail="Unread inbox item"
                        href="/messages"
                        urgency="now"
                      />
                    ))}
                    {rest
                      .filter((i) => i.kind === "Notice" || i.kind === "Endorsements")
                      .map((item, i) => (
                        <AgendaDueItem
                          key={`note-${i}`}
                          kind={item.kind}
                          title={item.title}
                          detail={item.detail}
                          href={item.href}
                          urgency={agendaUrgencyFromFlags(item.urgent)}
                        />
                      ))}
                  </ul>
                )}
              </section>
            </details>

            {owned ? (
              <details className="lo-card" style={{ marginBottom: 12 }}>
                <summary className="lo-agenda-heading">Interest groups & endorsements</summary>
                <div style={{ marginTop: 12 }}>
                  <InterestGroupsPanel
                    groups={INTEREST_GROUPS.map((g) => ({
                      id: g.id,
                      name: g.name,
                      category: g.category,
                      summary: g.summary,
                      influenceWeight: g.influenceWeight,
                    }))}
                    existing={igEndorsements.map((e) => ({
                      groupId: e.groupId,
                      status: e.status,
                      alignment: Number(e.alignment),
                    }))}
                  />
                </div>
              </details>
            ) : null}
          </section>

          <aside className="lo-agenda-side">
            <section className="lo-agenda-panel">
              <h2 className="lo-agenda-heading">Status</h2>
              {owned ? (
                <>
                  <p className="lo-agenda-meta">
                    {seatLabel ? `Assembly · ${seatLabel}` : "Unelected"}
                    {partyName ? ` · ${partyName}` : ""}
                  </p>
                  <p className="lo-agenda-meta">
                    {actionsRemaining != null && actionsGranted != null
                      ? `Actions ${actionsRemaining} / ${actionsGranted}`
                      : `Monthly allowance ${WORLD_CONFIG.actions.standardActionsPerTick}`}
                  </p>
                  <p className="lo-agenda-meta">Role: {roleLabel(agendaRole)}</p>
                </>
              ) : (
                <p className="lo-agenda-meta">No politician linked.</p>
              )}
            </section>

            <section className="lo-agenda-panel">
              <h2 className="lo-agenda-heading">Calendar</h2>
              <p className="lo-agenda-meta">
                Assembly {formatGameDate(NEXT_ASSEMBLY_ELECTION)}
                {Number.isFinite(daysToAssembly) ? ` · ${daysToAssembly}d` : ""}
              </p>
              <p className="lo-agenda-meta">
                Presidential {formatGameDate(NEXT_PRESIDENTIAL_ELECTION)}
                {Number.isFinite(daysToPres) ? ` · ${daysToPres}d` : ""}
              </p>
            </section>

            <details className="lo-agenda-panel">
              <summary className="lo-agenda-heading" style={{ cursor: "pointer" }}>
                First steps & orientation
              </summary>
              <FirstStepsChecklist steps={firstSteps} worldStatus={worldStatus} />
              <TerenaGuide variant={owned && !seatLabel ? "unelected" : "agenda"} />
            </details>

            <details className="lo-agenda-panel">
              <summary className="lo-agenda-heading" style={{ cursor: "pointer" }}>
                Following & recent
              </summary>
              <RecentAndBookmarks compact />
            </details>

            <form action={signOut}>
              <button type="submit" className="lo-btn lo-btn-ghost lo-btn-compact">
                Sign out
              </button>
            </form>
          </aside>
        </div>
      </div>
    </GameShell>
  );
}
