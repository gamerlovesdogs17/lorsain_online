import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { CANON_ISSUES } from "@lorsain/content/issues";
import { getDb } from "@/lib/db";
import { listNationalIssueSalience } from "@lorsain/db/services/opinion-authoritative";
import { PolicyPositionsPanel } from "@/components/issues/PolicyPositionsPanel";

export const dynamic = "force-dynamic";

export default async function IssuesPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  const salienceRows = await listNationalIssueSalience(getDb()).catch(() => []);
  const salience = Object.fromEntries(salienceRows.map((r) => [r.issueId, r.value]));
  const byDimension = new Map<string, typeof CANON_ISSUES>();
  for (const issue of CANON_ISSUES) {
    const list = byDimension.get(issue.dimension) ?? [];
    list.push(issue);
    byDimension.set(issue.dimension, list);
  }

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Public policy</p>
          <h1>Issues</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Recognizable policy questions that shape campaigns, parties and votes. Public importance
            moves with conditions; exact voter maths stay private.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <Link href="/laws" className="lo-btn lo-btn-ghost lo-btn-compact">Laws</Link>
          <Link href="/statistics" className="lo-btn lo-btn-ghost lo-btn-compact">Statistics</Link>
          <span className="lo-pill">{CANON_ISSUES.length} issues</span>
        </div>
      </div>

      <div className="lo-two-col">
        <div>
      <PolicyPositionsPanel />

      {[...byDimension.entries()].map(([dimension, issues]) => (
        <section key={dimension} className="lo-card" style={{ marginBottom: 16 }}>
          <h2>{dimension}</h2>
          <ul className="lo-stack">
            {issues.map((issue) => {
              const s = salience[issue.id];
              const pct = s != null ? Math.round(s * 100) : null;
              return (
                <li key={issue.id}>
                  <strong>{issue.name}</strong>
                  {pct != null ? ` · public importance ${pct}%` : ""}
                  <div className="lo-muted">{issue.description}</div>
                  <div className="lo-muted">                    {issue.low} ↔ {issue.high}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
        </div>
        <aside>
          <section className="lo-card">
            <h2 style={{ fontSize: "1rem" }}>Public importance</h2>
            <p className="lo-muted" style={{ marginTop: 0 }}>
              Relative attention on the national agenda. Exact electoral weights stay private.
            </p>
            <div className="lo-poll-bars">
              {CANON_ISSUES.slice()
                .sort((a, b) => (salience[b.id] ?? 0) - (salience[a.id] ?? 0))
                .slice(0, 12)
                .map((issue) => {
                  const s = salience[issue.id] ?? 0;
                  return (
                    <div key={issue.id} className="lo-poll-bar-row">
                      <strong style={{ fontSize: "0.8rem" }}>{issue.name}</strong>
                      <div className="lo-poll-bar-track" aria-hidden>
                        <div className="lo-poll-bar-fill" style={{ width: `${Math.max(4, s * 100)}%` }} />
                      </div>
                      <span>{Math.round(s * 100)}%</span>
                    </div>
                  );
                })}
            </div>
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
