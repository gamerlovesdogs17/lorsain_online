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
  politicians,
  worldState,
} from "@lorsain/db/schema";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import {
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";
import { getShellPlayer } from "@/lib/owned-politician";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { deriveStatus } from "@/lib/elections";
import { getAgendaExecutiveBlock } from "@/lib/executive";
import { TerenaGuide } from "@/components/onboarding/TerenaGuide";
import { BeginnerTutorial } from "@/components/onboarding/BeginnerTutorial";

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

  let partyName: string | null = null;
  let partyShort: string | null = null;
  let partyColor: string | null = null;
  let myCandidacies: { electionId: string; title: string }[] = [];
  let endorsementsIn = 0;
  let seatLabel: string | null = null;
  let openVotes: { id: string; title: string; shortCode: string }[] = [];
  const legExtra: AgendaItem[] = [];
  let executiveBlock: Awaited<ReturnType<typeof getAgendaExecutiveBlock>> = null;

  if (owned) {
    const mem = await db
      .select({ name: parties.name, short: parties.shortName, color: parties.colorHex })
      .from(partyMemberships)
      .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
      .where(and(eq(partyMemberships.politicianId, owned.id), isNull(partyMemberships.leftAt)))
      .limit(1);
    partyName = mem[0]?.name ?? null;
    partyShort = mem[0]?.short ?? null;
    partyColor = mem[0]?.color ?? null;

    const cands = await db
      .select({ electionId: candidacies.electionId, title: electionWindows.title })
      .from(candidacies)
      .innerJoin(electionWindows, eq(candidacies.electionId, electionWindows.electionId))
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
      title: c.title,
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
      title: place ? `${place} race` : e.title.replace(/\s* - \s*C\d+\s*$/i, "").trim() || e.title,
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
      title: n.type.replaceAll("_", " "),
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

  return (
    <GameShell
      gameDateLabel={formatGameDate(gameDate)}
      player={shellPlayer}
    >
      {owned ? <BeginnerTutorial auto /> : null}
      <div className="lo-page-title">
        <p className="lo-eyebrow">Personal</p>
        <h1>Agenda</h1>
        <p className="lo-page-sub">
          {owned ? owned.fullName : account.username}
          {partyName ? ` · ${partyName}` : ""}
          {seatLabel ? ` · ${seatLabel}` : homeLabel ? ` · Home: ${homeLabel}` : ""}
          {!account.emailVerified ? " · email not verified" : ""}
        </p>
      </div>

      {openVotes.length > 0 ? (
        <div className="lo-deadline-alert" role="status">
          {openVotes.length} floor vote{openVotes.length === 1 ? "" : "s"} need your attention.{" "}
          <Link href={`/assembly/bills/${openVotes[0]!.id}`}>{openVotes[0]!.shortCode}</Link>
          {openVotes.length > 1 ? " and others" : ""}.
        </div>
      ) : null}

      <div className="lo-agenda-grid">
        <section className="lo-agenda-main">
          <h2 className="lo-agenda-heading">Pending</h2>
          {decisions.length === 0 && rest.length === 0 ? (
            <p className="lo-agenda-empty">No open items. The political calendar is quiet for now.</p>
          ) : (
            <ul className="lo-agenda-list">
              {[...decisions, ...rest].map((item, i) => (
                <li key={`${item.kind}-${i}`} className={item.urgent ? "lo-agenda-item is-urgent" : "lo-agenda-item"}>
                  <span className="lo-agenda-kind">{item.kind}</span>
                  {item.href ? (
                    <Link href={item.href} className="lo-agenda-title">
                      {item.title}
                    </Link>
                  ) : (
                    <span className="lo-agenda-title">{item.title}</span>
                  )}
                  <span className="lo-agenda-detail">{item.detail}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="lo-agenda-side">
          <TerenaGuide variant={owned && !seatLabel ? "unelected" : "agenda"} />
          <section className="lo-agenda-panel">
            <h2 className="lo-agenda-heading">Office</h2>
            {owned ? (
              <>
                <p className="lo-agenda-panel-lead">
                  <Link href={`/politicians/${owned.slug}`}>{owned.fullName}</Link>
                </p>
                <p className="lo-agenda-meta">
                  {seatLabel ? `Assembly ${seatLabel}` : "Not currently holding an Assembly seat"}
                </p>
                <p className="lo-agenda-meta">
                  Political actions available each in-game month:{" "}
                  {WORLD_CONFIG.actions.standardActionsPerTick}
                </p>
              </>
            ) : (
              <p className="lo-agenda-meta">No politician linked to this account.</p>
            )}
            <div className="lo-agenda-actions">
              {!owned ? (
                <Link href="/create" className="lo-btn lo-btn-primary">
                  Create politician
                </Link>
              ) : (
                <>
                  <Link href="/assembly" className="lo-btn lo-btn-ghost">
                    Assembly
                  </Link>
                  <Link href="/assembly/bills" className="lo-btn lo-btn-ghost">
                    Bills
                  </Link>
                  <Link href="/executive" className="lo-btn lo-btn-ghost">
                    Executive
                  </Link>
                  <Link href="/messages" className="lo-btn lo-btn-ghost">
                    Messages{unread.length ? ` (${unread.length})` : ""}
                  </Link>
                </>
              )}
            </div>
          </section>

          {executiveBlock ? (
            <section className="lo-agenda-panel">
              <h2 className="lo-agenda-heading">Executive developments</h2>
              <p className="lo-agenda-panel-lead">
                {executiveBlock.office.isPresident
                  ? "Office of the President"
                  : executiveBlock.office.minister?.portfolioName ?? "Ministerial office"}
              </p>
              {executiveBlock.office.isPresident ? (
                <p className="lo-agenda-meta">
                  {executiveBlock.pendingBills.length} bill
                  {executiveBlock.pendingBills.length === 1 ? "" : "s"} awaiting signature
                  {executiveBlock.vacant > 0 ? ` · ${executiveBlock.vacant} vacant portfolios` : ""}
                </p>
              ) : (
                <p className="lo-agenda-meta">
                  {executiveBlock.openCensure.length > 0
                    ? "Censure motion touches this portfolio"
                    : "No open censure against this portfolio"}
                </p>
              )}
              {executiveBlock.programme[0] ? (
                <p className="lo-agenda-meta">Programme: {executiveBlock.programme[0].title}</p>
              ) : (
                <p className="lo-agenda-meta">No programme items recorded</p>
              )}
              {executiveBlock.proposedCoalitions[0] ? (
                <p className="lo-agenda-meta">
                  Proposed agreement: {executiveBlock.proposedCoalitions[0].title}
                </p>
              ) : null}
              <div className="lo-agenda-actions">
                <Link href="/executive" className="lo-btn lo-btn-ghost">
                  Presidential office
                </Link>
                <Link href="/executive/cabinet" className="lo-btn lo-btn-ghost">
                  Cabinet
                </Link>
              </div>
            </section>
          ) : null}

          <section className="lo-agenda-panel">
            <h2 className="lo-agenda-heading">Calendar</h2>
            <p className="lo-agenda-meta">
              Republic of Terena · in-game calendar
            </p>
            <p className="lo-agenda-meta">
              Next Assembly election: {formatGameDate(NEXT_ASSEMBLY_ELECTION)}
              {Number.isFinite(daysToAssembly) ? ` (${daysToAssembly} in-game days)` : ""}
            </p>
            <p className="lo-agenda-meta">
              Next presidential election: {formatGameDate(NEXT_PRESIDENTIAL_ELECTION)}
              {Number.isFinite(daysToPres) ? ` (${daysToPres} in-game days)` : ""}
            </p>
            <p className="lo-agenda-meta">
              Presidential term {WORLD_CONFIG.simulation.presidentialTermYears}y · Assembly{" "}
              {WORLD_CONFIG.simulation.assemblyTermYears}y
            </p>
          </section>

          <form action={signOut}>
            <button type="submit" className="lo-btn lo-btn-ghost">
              Sign out
            </button>
          </form>
        </aside>
      </div>
    </GameShell>
  );
}
