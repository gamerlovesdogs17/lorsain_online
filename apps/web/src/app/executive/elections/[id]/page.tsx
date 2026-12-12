import Link from "next/link";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { getGameDateLabel, getPresidentialElection } from "@/lib/executive";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function roundLabel(type: string) {
  if (type === "elect") return "Elected";
  if (type === "eliminate") return "Eliminated";
  if (type === "tie_break") return "Tie-break";
  return type;
}

export default async function PresidentialElectionPage({ params }: Params) {
  const { id } = await params;
  const [gameDateLabel, detail] = await Promise.all([
    getGameDateLabel(),
    getPresidentialElection(id),
  ]);
  if (!detail) notFound();

  const { election, windows, candidates, phase, summary } = detail;
  const nameOf = (pid: string) => candidates.find((c) => c.politicianId === pid)?.fullName ?? pid;
  const slugOf = (pid: string) => candidates.find((c) => c.politicianId === pid)?.slug;
  const winnerId = summary?.winner ?? summary?.elected?.[0] ?? null;
  const rounds = summary?.rounds ?? [];

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/executive/campaigns">Presidential campaigns</Link>
        </p>
        <h1>{windows.title}</h1>
        <p className="lo-page-sub">
          National ranked-choice vote · {phase}
          {summary?.method ? ` · ${summary.method.replaceAll("_", " ")}` : ""}
        </p>
      </div>
      <ExecutiveSubnav current="campaigns" />

      <header className="lo-exec-masthead">
        <p className="lo-exec-office-label">
          {election.resolvedAt ? "Certified winner" : "Field"}
        </p>
        <h2 className="lo-exec-president-name">
          {winnerId ? (
            slugOf(winnerId) ? (
              <Link href={`/politicians/${slugOf(winnerId)}`}>{nameOf(winnerId)}</Link>
            ) : (
              nameOf(winnerId)
            )
          ) : (
            <span className="lo-exec-vacant">
              {election.resolvedAt ? "No winner recorded" : "Count not yet published"}
            </span>
          )}
        </h2>
        <p className="lo-exec-termline">
          Instant-runoff · one national seat
          {typeof summary?.quota === "number" ? ` · Droop quota ${summary.quota}` : ""}
        </p>
        <div className="lo-exec-rule" aria-hidden="true" />
      </header>

      <div className="lo-exec-grid">
        <section>
          {rounds.length > 0 ? (
            <div className="lo-exec-panel">
              <h2 className="lo-exec-panel-title">RCV rounds</h2>
              <div className="lo-rcv-rounds">
                {rounds.map((r, i) => (
                  <div key={`${r.type}-${r.candidateId}-${i}`} className="lo-rcv-round">
                    <span className="lo-rcv-round-n">
                      Round {i + 1} · {roundLabel(r.type)}
                    </span>
                    <div>
                      <p className="lo-agenda-title" style={{ margin: 0 }}>
                        {slugOf(r.candidateId) ? (
                          <Link href={`/politicians/${slugOf(r.candidateId)}`}>
                            {nameOf(r.candidateId)}
                          </Link>
                        ) : (
                          nameOf(r.candidateId)
                        )}
                      </p>
                      <p className="lo-exec-meta">
                        {"votes" in r && typeof r.votes === "number" ? `${r.votes.toFixed(1)} votes` : null}
                        {"surplus" in r && typeof r.surplus === "number" ? ` · surplus ${r.surplus.toFixed(1)}` : null}
                        {"reason" in r && r.reason ? ` · ${r.reason}` : null}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="lo-exec-panel">
              <h2 className="lo-exec-panel-title">RCV rounds</h2>
              <p className="lo-agenda-empty">
                {election.resolvedAt
                  ? "This result has no round transcript in resultSummary."
                  : "Rounds appear here once the national count is published."}
              </p>
            </div>
          )}
        </section>
        <aside>
          <section className="lo-exec-panel">
            <h2 className="lo-exec-panel-title">Candidates</h2>
            {candidates.length === 0 ? (
              <p className="lo-agenda-empty">No candidacies filed.</p>
            ) : (
              <ul className="lo-agenda-list">
                {candidates.map((c) => {
                  const tally = summary?.finalTallies?.[c.politicianId];
                  return (
                    <li key={c.politicianId} className="lo-agenda-item">
                      <span className="lo-agenda-kind">
                        {winnerId === c.politicianId ? "Winner" : c.place ? `Place ${c.place}` : "Candidate"}
                      </span>
                      <Link href={`/politicians/${c.slug}`} className="lo-agenda-title">
                        {c.fullName}
                      </Link>
                      <span className="lo-agenda-detail">
                        {typeof tally === "number" ? `${tally.toFixed(1)} final` : "National ballot"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="lo-agenda-actions">
              <Link href={`/campaign/${election.id}`} className="lo-btn lo-btn-ghost">
                Campaign desk
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
