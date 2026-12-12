import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ExecutiveSubnav } from "@/components/executive/ExecutiveSubnav";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { getGameDateLabel, getPresidentialCampaigns } from "@/lib/executive";

export const dynamic = "force-dynamic";

export default async function PresidentialCampaignsPage() {
  const [gameDateLabel, contests] = await Promise.all([
    getGameDateLabel(),
    getPresidentialCampaigns(),
  ]);
  const open = contests.filter((c) => !c.resolvedAt);
  const resolved = contests.filter((c) => c.resolvedAt);

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/executive">Office of the President</Link>
        </p>
        <h1>Presidential campaigns</h1>
        <p className="lo-page-sub">
          National ranked-choice ballot · {WORLD_CONFIG.simulation.presidentialTermYears}-year term ·
          two elected terms maximum · assumption on 20 January.
        </p>
      </div>
      <ExecutiveSubnav current="campaigns" />

      <section className="lo-exec-panel">
        <h2 className="lo-exec-panel-title">Open contests</h2>
        {open.length === 0 ? (
          <p className="lo-agenda-empty">No presidential elections are currently open.</p>
        ) : (
          <div className="lo-exec-ledger">
            {open.map((e) => (
              <div key={e.id} className="lo-exec-ledger-row">
                <span className="lo-exec-portfolio">{e.title}</span>
                <span>
                  <Link href={`/executive/elections/${e.id}`}>National count</Link>
                  {" · "}
                  <Link href={`/campaign/${e.id}`}>Campaign</Link>
                </span>
                <span className="lo-exec-meta">{e.phase}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="lo-exec-panel">
        <h2 className="lo-exec-panel-title">Declared results</h2>
        {resolved.length === 0 ? (
          <p className="lo-agenda-empty">No presidential results have been published yet.</p>
        ) : (
          <div className="lo-exec-ledger">
            {resolved.map((e) => (
              <div key={e.id} className="lo-exec-ledger-row">
                <span className="lo-exec-portfolio">{e.title}</span>
                <Link href={`/executive/elections/${e.id}`}>RCV rounds</Link>
                <span className="lo-exec-meta">resolved</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </GameShell>
  );
}
