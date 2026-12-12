import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { CampaignPanel } from "@/components/campaign/CampaignPanel";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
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
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";
import { getConstituency } from "@lorsain/content/geography";
import { ElectoralMap } from "@/components/maps/ElectoralMap";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ electionId: string }> };

export default async function CampaignPage({ params }: Props) {
  const { electionId } = await params;
  const account = await getCurrentAccount().catch(() => null);
  const me = account ? await getOwnedPolitician(account.id) : null;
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
    ? `District ${constituency.district_number} · ${constituency.plurality_province_name}`
    : election.constituencyId;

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
    <GameShell
      gameDateLabel={formatGameDate(gameDate)}
      player={
        account && me
          ? {
              fullName: me.fullName,
              initials: me.fullName.slice(0, 2).toUpperCase(),
              partyShort: null,
              partyColor: "#5a7d8c",
              constituencyLabel: placeLabel ?? null,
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
        <p className="lo-eyebrow">Campaign</p>
        <h1>{windows.title}</h1>
        <p className="lo-page-sub">
          {placeLabel} · {windows.seats} seat(s) · {status}
          {summary?.engineeringFixture ? " · engineering fixture election" : ""}
        </p>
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
            <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Status</h2>
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              Filing closes {windows.filingClosesAt.toISOString().slice(0, 16)}Z
            </p>
            <p style={{ margin: "4px 0 0", fontSize: "0.9rem" }}>
              Campaign closes {windows.campaignClosesAt.toISOString().slice(0, 16)}Z
            </p>
            <p style={{ margin: "4px 0 0", fontSize: "0.9rem" }}>
              Voting closes {windows.votingClosesAt.toISOString().slice(0, 16)}Z
            </p>
          </div>

          <div className="lo-card" style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Candidates</h2>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {cands.map((c) => (
                <li key={c.politicianId}>
                  <Link href={`/politicians/${c.slug}`}>{c.fullName}</Link>
                  {c.place ? ` · place ${c.place}` : ""}
                  {summary?.elected?.includes(c.politicianId) ? " · elected" : ""}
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
