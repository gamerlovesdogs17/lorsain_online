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
      <div className="lo-page-title">
        <p className="lo-eyebrow">Public policy</p>
        <h1>Issues</h1>
        <p className="lo-page-sub">
          Recognizable policy questions that shape campaigns, parties and votes. Public importance
          moves with conditions; exact voter maths stay private.{" "}
          <Link href="/laws">Current laws</Link>
          {" · "}
          <Link href="/statistics">Statistics</Link>
        </p>
      </div>

      <PolicyPositionsPanel />

      {[...byDimension.entries()].map(([dimension, issues]) => (
        <section key={dimension} className="lo-card">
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
                  <div className="lo-muted">
                    {issue.low} ↔ {issue.high}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </GameShell>
  );
}
