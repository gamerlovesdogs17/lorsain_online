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
} from "@lorsain/db/schema";
import { deriveStatus, publicPoll } from "@/lib/elections";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";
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

  const status = election.resolvedAt ? "resolved" : deriveStatus(windows);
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
  } | null;

  return (
    <GameShell
      gameDateLabel={formatGameDate(SCENARIO_START_DATE)}
      player={
        account && me
          ? {
              fullName: me.fullName,
              initials: me.fullName.slice(0, 2).toUpperCase(),
              partyShort: null,
              partyColor: "#5a7d8c",
              constituencyLabel: election.constituencyId,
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
          {election.constituencyId} · {windows.seats} seat(s) · status {status}
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Electoral geography</h2>
        <ElectoralMap initialMode="constituencies" />
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Candidates</h2>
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
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Polling (imperfect)</h2>
          <p style={{ margin: "0 0 8px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Margin of error ±{poll.marginOfError} pts — not ground truth.
          </p>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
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
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <CampaignPanel
            electionId={electionId}
            status={status}
            isCandidate={isCandidate}
          />
        </div>
      ) : null}

      {status === "resolved" && summary ? (
        <div className="lo-card" style={{ marginBottom: 16, borderColor: "var(--color-accent)" }}>
          <h2 style={{ fontSize: "1.15rem", fontFamily: "var(--font-serif)" }}>Results</h2>
          <p style={{ margin: "0 0 8px", color: "var(--color-text-muted)" }}>
            Droop quota {summary.quota} · seat(s) filled. Unsuccessful candidates retain careers.
          </p>
          <ol>
            {(summary.elected ?? []).map((pid) => {
              const c = cands.find((x) => x.politicianId === pid);
              return <li key={pid}>{c?.fullName ?? pid}</li>;
            })}
          </ol>
        </div>
      ) : null}

      <p>
        <Link href="/elections" className="lo-btn lo-btn-ghost">
          ← Elections
        </Link>
      </p>
    </GameShell>
  );
}
