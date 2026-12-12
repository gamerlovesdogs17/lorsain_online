import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount, destroySession } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import {
  accountOwnership,
  candidacies,
  electionWindows,
  elections,
  messages,
  notifications,
  parties,
  partyMemberships,
  politicalEndorsements,
  politicians,
} from "@lorsain/db/schema";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import {
  CANON_SCENARIO,
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";
import { describeTimeMapping, WORLD_CONFIG } from "@lorsain/content/world-config";
import { deriveStatus } from "@/lib/elections";

export const dynamic = "force-dynamic";

async function signOut() {
  "use server";
  await destroySession();
  redirect("/");
}

export default async function AgendaPage() {
  let account = null as Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch {
    account = null;
  }
  if (!account) redirect("/login");

  const db = getDb();
  let owned: { id: string; fullName: string; slug: string } | null = null;
  try {
    const rows = await db
      .select({
        id: politicians.id,
        fullName: politicians.fullName,
        slug: politicians.slug,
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
          .select({ id: messages.id })
          .from(messages)
          .where(and(eq(messages.recipientId, owned.id), isNull(messages.readAt)))
          .limit(5)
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
  let myCandidacies: { electionId: string; title: string }[] = [];
  let endorsementsIn: number = 0;
  if (owned) {
    const mem = await db
      .select({ name: parties.name })
      .from(partyMemberships)
      .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
      .where(and(eq(partyMemberships.politicianId, owned.id), isNull(partyMemberships.leftAt)))
      .limit(1);
    partyName = mem[0]?.name ?? null;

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
  }

  const daysToAssembly = daysBetween(SCENARIO_START_DATE, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(SCENARIO_START_DATE, NEXT_PRESIDENTIAL_ELECTION);

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={{
        fullName: owned?.fullName ?? account.username,
        initials: (owned?.fullName ?? account.username).slice(0, 2).toUpperCase(),
        partyShort: partyName?.slice(0, 3).toUpperCase() ?? null,
        partyColor: "#5a7d8c",
        constituencyLabel: null,
      }}
    >
      <div className="lo-page-title">
        <p className="lo-eyebrow">Personal</p>
        <h1>Agenda</h1>
        <p className="lo-page-sub">
          Signed in as {account.username}
          {account.emailVerified ? "" : " · email not verified yet"}
          {partyName ? ` · ${partyName}` : ""}
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Your developments</h2>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.9rem", color: "var(--color-text-secondary)" }}>
          {unread.length > 0 ? (
            <li>
              {unread.length} unread message{unread.length === 1 ? "" : "s"} —{" "}
              <Link href="/messages">open inbox</Link>
            </li>
          ) : (
            <li>
              No unread messages — <Link href="/messages">inbox</Link>
            </li>
          )}
          {endorsementsIn > 0 ? <li>{endorsementsIn} active endorsement(s) received</li> : null}
          {myCandidacies.map((c) => (
            <li key={c.electionId}>
              Campaigning: {c.title} — <Link href={`/campaign/${c.electionId}`}>campaign desk</Link>
            </li>
          ))}
          {openElections.slice(0, 4).map((e) => {
            const status = e.resolvedAt
              ? "resolved"
              : deriveStatus({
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
            return (
              <li key={e.id}>
                Election {e.constituencyId} · {status} —{" "}
                <Link href={`/campaign/${e.id}`}>{e.title}</Link>
              </li>
            );
          })}
          {recentNotes.slice(0, 3).map((n) => (
            <li key={n.id}>Notification: {n.type.replaceAll("_", " ")}</li>
          ))}
          {!owned ? (
            <li>Create a politician to enter parties, campaigns, and elections.</li>
          ) : (
            <li>
              Actions replenish each tick ({WORLD_CONFIG.actions.standardActionsPerTick} standard).{" "}
              <Link href="/parties">Parties</Link> · <Link href="/elections">Elections</Link>
            </li>
          )}
        </ul>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Institutional calendar</h2>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
          Scenario {CANON_SCENARIO.id} · Assembly election in {daysToAssembly} game-days (
          {formatGameDate(NEXT_ASSEMBLY_ELECTION)}); presidential in {daysToPres} (
          {formatGameDate(NEXT_PRESIDENTIAL_ELECTION)}). {describeTimeMapping()}.
        </p>
      </div>

      <div className="lo-card">
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Your politician</h2>
        {owned ? (
          <p style={{ margin: "0 0 12px", fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
            <Link href={`/politicians/${owned.slug}`}>{owned.fullName}</Link>
          </p>
        ) : (
          <p style={{ margin: "0 0 12px", fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
            No politician yet. Create one to enter public life.
          </p>
        )}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {!owned ? (
            <Link href="/create" className="lo-btn lo-btn-primary">
              Create politician
            </Link>
          ) : (
            <>
              <Link href={`/politicians/${owned.slug}`} className="lo-btn lo-btn-primary">
                View profile
              </Link>
              <Link href="/parties" className="lo-btn lo-btn-ghost">
                Parties
              </Link>
              <Link href="/messages" className="lo-btn lo-btn-ghost">
                Messages
              </Link>
            </>
          )}
          <form action={signOut}>
            <button type="submit" className="lo-btn lo-btn-ghost">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </GameShell>
  );
}
