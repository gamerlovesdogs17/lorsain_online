import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { CampaignPanel } from "@/components/campaign/CampaignPanel";
import { CampaignLedger } from "@/components/campaign/CampaignLedger";
import { getVoterBlocsForConstituency } from "@lorsain/content/voter-blocs";
import { ElectionStageTrack } from "@/components/elections/ElectionStageTrack";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician, getShellPlayer } from "@/lib/owned-politician";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";
import { PoliticianIdentity } from "@/components/ui/PoliticianIdentity";
import { getDb } from "@/lib/db";
import {
  candidacies,
  elections,
  electionWindows,
  parties,
  partyMemberships,
  politicians,
  campaignActionLog,
  campaignResources,
  worldState,
} from "@lorsain/db/schema";
import { deriveStatus, ensureActionAllowance, publicPoll } from "@/lib/elections";
import { formatGameDate } from "@lorsain/sim-core";
import { formatElectionStage, formatRealDeadline, labelGameCalendar } from "@/lib/format-display";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";
import { getConstituency } from "@lorsain/content/geography";
import { ElectoralMap } from "@/components/maps/ElectoralMap";
import { initialsFromName } from "@/lib/slug";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ electionId: string }> };

export default async function CampaignPage({ params }: Props) {
  const { electionId } = await params;
  const account = await getCurrentAccount().catch(() => null);
  const me = account ? await getOwnedPolitician(account.id) : null;
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const db = getDb();

  const el = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
  const election = el[0];
  if (!election) notFound();
  const win = await db
    .select()
    .from(electionWindows)
    .where(eq(electionWindows.electionId, electionId))
    .limit(1);
  const windows = win[0];
  // Prefer authoritative windows; fall back so fixture races without windows still render.
  if (!windows && !election.scheduledAt) notFound();
  const effectiveWindows = windows ?? {
    electionId,
    filingOpensAt: new Date(0),
    filingClosesAt: new Date(0),
    campaignOpensAt: new Date(0),
    campaignClosesAt: election.scheduledAt ?? new Date(),
    votingOpensAt: election.scheduledAt ?? new Date(),
    votingClosesAt: election.scheduledAt ?? new Date(),
    title: null as string | null,
    seats: 1,
  };

  const ws = await db.select().from(worldState).limit(1);
  const gameDate = ws[0]?.gameDate ?? SCENARIO_START_DATE;

  const status = election.resolvedAt
    ? "resolved"
    : windows
      ? deriveStatus(effectiveWindows as typeof windows)
      : (election.status ?? "campaign");
  const constituency = election.constituencyId
    ? getConstituency(election.constituencyId)
    : undefined;
  const placeLabel = constituency
    ? `${constituency.name} · ${constituency.plurality_province_name}`
    : "National contest";

  const cands = await db
    .select({
      politicianId: candidacies.politicianId,
      fullName: politicians.fullName,
      slug: politicians.slug,
      place: candidacies.finishedPlace,
      partyShort: parties.shortName,
      partyColor: parties.colorHex,
      partyCanon: parties.canonId,
    })
    .from(candidacies)
    .innerJoin(politicians, eq(candidacies.politicianId, politicians.id))
    .leftJoin(
      partyMemberships,
      and(eq(partyMemberships.politicianId, politicians.id), isNull(partyMemberships.leftAt)),
    )
    .leftJoin(parties, eq(partyMemberships.partyId, parties.id))
    .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)));

  const isCandidate = me ? cands.some((c) => c.politicianId === me.id) : false;
  let actionsRemaining: number | null = null;
  let campaignFunds = 0;
  let campaignVolunteers = 0;
  if (me) {
    try {
      const allowance = await ensureActionAllowance(me.id);
      actionsRemaining = Math.max(0, allowance.granted - allowance.spent);
    } catch {
      actionsRemaining = null;
    }
    try {
      const [res] = await db
        .select()
        .from(campaignResources)
        .where(
          and(
            eq(campaignResources.electionId, electionId),
            eq(campaignResources.politicianId, me.id),
          ),
        )
        .limit(1);
      if (res) {
        campaignFunds = Number(res.funds) || 0;
        campaignVolunteers = Number(res.volunteers) || 0;
      }
    } catch {
      /* table may be pending migration on older DBs */
    }
  }
  const ledgerRowsRaw =
    me && isCandidate
      ? await db
          .select({
            id: campaignActionLog.id,
            actionType: campaignActionLog.actionType,
            cost: campaignActionLog.cost,
            createdAt: campaignActionLog.createdAt,
            payload: campaignActionLog.payload,
          })
          .from(campaignActionLog)
          .where(
            and(
              eq(campaignActionLog.electionId, electionId),
              eq(campaignActionLog.politicianId, me.id),
            ),
          )
          .orderBy(desc(campaignActionLog.createdAt))
          .limit(40)
      : [];
  let totalRaised = 0;
  let totalSpent = 0;
  const ledgerRows = ledgerRowsRaw.map((r) => {
    const payload = (r.payload ?? {}) as Record<string, unknown>;
    const spentFunds = Number(payload.spentFunds ?? 0) || 0;
    const resources = payload.resources as { funds?: number } | undefined;
    if (r.actionType === "fundraise" && resources?.funds != null) {
      totalRaised += 1.2; // soft aggregate from raise actions
    }
    if (spentFunds > 0) totalSpent += spentFunds;
    return {
      id: r.id,
      actionType: r.actionType,
      cost: r.cost,
      createdAt: r.createdAt,
      spentFunds,
      fundsAfter: resources?.funds,
      ledgerKind: typeof payload.ledgerKind === "string" ? payload.ledgerKind : undefined,
    };
  });

  const portraitUrls = await getApprovedPortraitUrls(cands.map((c) => c.politicianId));
  let poll = null as Awaited<ReturnType<typeof publicPoll>> | null;
  try {
    poll = await publicPoll(electionId);
  } catch {
    poll = null;
  }

  const summary = election.resultSummary as {
    elected?: string[];
    quota?: number;
    moe?: number;
    finalTallies?: Record<string, number>;
    engineeringFixture?: boolean;
  } | null;

  const totalTally = summary?.finalTallies
    ? Object.values(summary.finalTallies).reduce((a, b) => a + b, 0)
    : 0;

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)} player={shellPlayer}>
      <div className="lo-inst-banner" data-institution="elections">
        <div>
          <p className="lo-eyebrow">Electoral contest</p>
          <h1>{effectiveWindows.title ?? `Campaign — ${placeLabel}`}</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            {placeLabel} · {effectiveWindows.seats} seat{effectiveWindows.seats === 1 ? "" : "s"} ·{" "}
            {formatElectionStage(status)}
          </p>
          <p className="lo-muted" style={{ margin: "8px 0 0" }}>
            {labelGameCalendar(formatGameDate(gameDate))}
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <span className="lo-pill">{formatElectionStage(status)}</span>
          <Link href="/elections" className="lo-btn lo-btn-ghost lo-btn-compact">
            National elections
          </Link>
        </div>
      </div>

      <ElectionStageTrack status={status} />

      <div className="lo-campaign-layout">
        <section className="lo-campaign-map-wrap lo-card">
          <h2 style={{ fontSize: "0.95rem", marginTop: 0 }}>Electoral geography</h2>
          <ElectoralMap
            initialMode="constituencies"
            selectedId={election.constituencyId ?? undefined}
            focusConstituencyId={
              election.electionType === "presidential_rcv" ? null : election.constituencyId
            }
            lockMode={election.constituencyId ? "constituencies" : undefined}
          />
          <p className="lo-map-caption">{placeLabel}</p>
        </section>

        <aside className="lo-campaign-side">
          <div className="lo-card" style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: "0.95rem", marginTop: 0 }}>Real-world deadlines</h2>
            <dl className="lo-deadline-dl">
              <div>
                <dt>Filing</dt>
                <dd>{formatRealDeadline(effectiveWindows.filingClosesAt, { withCountdown: true })}</dd>
              </div>
              <div>
                <dt>Campaign</dt>
                <dd>{formatRealDeadline(effectiveWindows.campaignClosesAt, { withCountdown: true })}</dd>
              </div>
              <div>
                <dt>Voting</dt>
                <dd>{formatRealDeadline(effectiveWindows.votingClosesAt, { withCountdown: true })}</dd>
              </div>
            </dl>
          </div>

          <div className="lo-card" style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: "0.95rem", marginTop: 0 }}>
              Candidates ({cands.length})
            </h2>
            {cands.length === 0 ? (
              <p className="lo-muted" style={{ margin: 0 }}>
                No filings yet.
              </p>
            ) : (
              <ul className="lo-candidate-list">
                {cands.map((c) => {
                  const elected = summary?.elected?.includes(c.politicianId);
                  const tally = summary?.finalTallies?.[c.politicianId];
                  const share =
                    typeof tally === "number" && totalTally > 0 ? tally / totalTally : null;
                  return (
                    <li key={c.politicianId} className="lo-candidate-row">
                      <PoliticianIdentity
                        fullName={c.fullName}
                        initials={initialsFromName(c.fullName)}
                        slug={c.slug}
                        partyColor={c.partyColor ?? "#5a7d8c"}
                        partyShort={c.partyShort}
                        portraitUrl={portraitUrls.get(c.politicianId) ?? null}
                        size="md"
                        subtitle={
                          elected
                            ? "Elected"
                            : c.place
                              ? `Place ${c.place}`
                              : share != null
                                ? `${(share * 100).toFixed(1)}%`
                                : null
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {poll ? (
            <div className="lo-card" style={{ marginBottom: 12 }}>
              <h2 style={{ fontSize: "0.95rem", marginTop: 0 }}>Published polling</h2>
              <p className="lo-muted" style={{ marginTop: 0 }}>
                Imperfect estimate only (MoE ±{poll.marginOfError} pts). Not official results or
                hidden electorate truth.
              </p>
              <ul className="lo-poll-bars">
                {poll.candidates
                  .slice()
                  .sort((a, b) => b.share - a.share)
                  .map((c) => {
                    const meta = cands.find((x) => x.politicianId === c.politicianId);
                    return (
                      <li key={c.politicianId}>
                        <div className="lo-poll-bar-label">
                          <span>{c.fullName}</span>
                          <span className="lo-tabular">{(c.share * 100).toFixed(1)}%</span>
                        </div>
                        <div className="lo-assembly-bar-track">
                          <div
                            className="lo-assembly-bar-fill"
                            style={{
                              width: `${Math.max(2, c.share * 100)}%`,
                              background: meta?.partyColor ?? "var(--color-accent)",
                            }}
                          />
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ) : null}

          {account && me ? (
            <div className="lo-card" style={{ marginBottom: 12 }}>
              <CampaignPanel
                electionId={electionId}
                status={status}
                isCandidate={isCandidate}
                actionsRemaining={actionsRemaining}
                initialFunds={campaignFunds}
                initialVolunteers={campaignVolunteers}
                blocArchetypes={
                  election.constituencyId
                    ? [
                        ...new Set(
                          (
                            getVoterBlocsForConstituency(election.constituencyId)?.blocs ?? []
                          ).map((b) => b.archetype),
                        ),
                      ]
                    : []
                }
              />
            </div>
          ) : null}

          {me && isCandidate ? (
            <div className="lo-card" style={{ marginBottom: 12 }}>
              <CampaignLedger
                rows={ledgerRows}
                totalRaised={Math.max(totalRaised, campaignFunds + totalSpent)}
                totalSpent={totalSpent}
              />
            </div>
          ) : null}

          {status === "resolved" && summary ? (
            <div className="lo-card" style={{ borderColor: "var(--color-accent)" }}>
              <h2 style={{ fontSize: "1.05rem", fontFamily: "var(--font-serif)", marginTop: 0 }}>
                Official results
              </h2>
              <p className="lo-muted">
                Droop quota {summary.quota} · {effectiveWindows.seats} seat
                {effectiveWindows.seats === 1 ? "" : "s"}
              </p>
              <ol className="lo-results-list">
                {(summary.elected ?? []).map((pid) => {
                  const c = cands.find((x) => x.politicianId === pid);
                  const tally = summary.finalTallies?.[pid];
                  const share =
                    typeof tally === "number" && totalTally > 0 ? tally / totalTally : null;
                  return (
                    <li key={pid}>
                      {c ? (
                        <PoliticianIdentity
                          fullName={c.fullName}
                          initials={initialsFromName(c.fullName)}
                          slug={c.slug}
                          partyColor={c.partyColor ?? "#5a7d8c"}
                          partyShort={c.partyShort}
                          portraitUrl={portraitUrls.get(pid) ?? null}
                          size="sm"
                          subtitle={
                            share != null
                              ? `${tally!.toFixed(1)} · ${(share * 100).toFixed(1)}%`
                              : typeof tally === "number"
                                ? tally.toFixed(1)
                                : "Elected"
                          }
                        />
                      ) : (
                        pid
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
        </aside>
      </div>
    </GameShell>
  );
}
