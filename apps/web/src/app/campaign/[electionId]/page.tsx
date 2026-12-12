import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { CampaignPanel } from "@/components/campaign/CampaignPanel";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician, getShellPlayer } from "@/lib/owned-politician";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";
import { initialsFromName } from "@/lib/slug";
import { getDb } from "@/lib/db";
import {
  candidacies,
  elections,
  electionWindows,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import { deriveStatus, publicPoll } from "@/lib/elections";
import { formatGameDate } from "@lorsain/sim-core";
import { formatElectionStage, formatRealDeadline, labelRealWorldDeadline } from "@/lib/format-display";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";
import { getConstituency } from "@lorsain/content/geography";
import { ElectoralMap } from "@/components/maps/ElectoralMap";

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
  if (!windows) notFound();

  const ws = await db.select().from(worldState).limit(1);
  const gameDate = ws[0]?.gameDate ?? SCENARIO_START_DATE;

  const status = election.resolvedAt ? "resolved" : deriveStatus(windows);
  const constituency = election.constituencyId
    ? getConstituency(election.constituencyId)
    : undefined;
  const placeLabel = constituency
    ? `${constituency.name} · ${constituency.plurality_province_name}`
    : null;

  const cands = await db
    .select({
      politicianId: candidacies.politicianId,
      fullName: politicians.fullName,
      slug: politicians.slug,
      place: candidacies.finishedPlace,
    })
    .from(candidacies)
    .innerJoin(politicians, eq(candidacies.politicianId, politicians.id))
    .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)));

  const isCandidate = me ? cands.some((c) => c.politicianId === me.id) : false;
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

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)} player={shellPlayer}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Campaign</p>
          <h1>{windows.title}</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            {placeLabel} · {windows.seats} seat(s) · {formatElectionStage(status)}
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <span className="lo-pill">{formatElectionStage(status)}</span>
        </div>
      </div>

      <div className="lo-campaign-layout">
        <section className="lo-campaign-map-wrap lo-card">
          <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Constituency map</h2>
          <ElectoralMap
            initialMode="constituencies"
            selectedId={election.constituencyId ?? undefined}
          />
          <p className="lo-map-caption">{placeLabel}</p>
        </section>

        <aside>
          <div className="lo-card" style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Real-world deadlines</h2>
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              {labelRealWorldDeadline(`Filing — ${formatRealDeadline(windows.filingClosesAt, { withCountdown: true })}`)}
            </p>
            <p style={{ margin: "6px 0 0", fontSize: "0.9rem" }}>
              {labelRealWorldDeadline(`Campaign — ${formatRealDeadline(windows.campaignClosesAt, { withCountdown: true })}`)}
            </p>
            <p style={{ margin: "6px 0 0", fontSize: "0.9rem" }}>
              {labelRealWorldDeadline(`Voting — ${formatRealDeadline(windows.votingClosesAt, { withCountdown: true })}`)}
            </p>
          </div>

          <div className="lo-card" style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Candidates</h2>
            <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
              {cands.map((c) => (
                <li
                  key={c.politicianId}
                  style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}
                >
                  <PoliticianPortrait
                    fullName={c.fullName}
                    initials={initialsFromName(c.fullName)}
                    partyColor="#5a7d8c"
                    portraitUrl={portraitUrls.get(c.politicianId) ?? null}
                    size={32}
                  />
                  <span>
                    <Link href={`/politicians/${c.slug}`}>{c.fullName}</Link>
                    {c.place ? ` · place ${c.place}` : ""}
                    {summary?.elected?.includes(c.politicianId) ? " · elected" : ""}
                  </span>
                </li>
              ))}
            </ul>
            {cands.length === 0 ? (
              <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No filings yet.</p>
            ) : null}
          </div>

          {poll ? (
            <div className="lo-card" style={{ marginBottom: 12 }}>
              <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Polling (imperfect)</h2>
              <p style={{ margin: "0 0 8px", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                MoE ±{poll.marginOfError} pts  -  not official results.
              </p>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.9rem" }}>
                {poll.candidates
                  .slice()
                  .sort((a, b) => b.share - a.share)
                  .map((c) => (
                    <li key={c.politicianId}>
                      {c.fullName}: {(c.share * 100).toFixed(1)}%
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}

          {account && me ? (
            <div className="lo-card" style={{ marginBottom: 12 }}>
              <CampaignPanel
                electionId={electionId}
                status={status}
                isCandidate={isCandidate}
              />
            </div>
          ) : null}

          {status === "resolved" && summary ? (
            <div className="lo-card" style={{ borderColor: "var(--color-accent)" }}>
              <h2 style={{ fontSize: "1.05rem", fontFamily: "var(--font-serif)" }}>
                Official results
              </h2>
              <p style={{ margin: "0 0 8px", color: "var(--color-text-muted)", fontSize: "0.85rem" }}>
                Droop quota {summary.quota} · {windows.seats} seat(s)
              </p>
              <ol>
                {(summary.elected ?? []).map((pid) => {
                  const c = cands.find((x) => x.politicianId === pid);
                  const tally = summary.finalTallies?.[pid];
                  return (
                    <li key={pid}>
                      {c?.fullName ?? pid}
                      {typeof tally === "number" ? ` · ${tally.toFixed(1)}` : ""}
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
        </aside>
      </div>

      <p style={{ marginTop: 16 }}>
        <Link href="/elections" className="lo-btn lo-btn-ghost">
          ← Elections
        </Link>
      </p>
    </GameShell>
  );
}
