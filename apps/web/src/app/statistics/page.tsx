import { GameShell } from "@/components/shell/GameShell";
import { StatisticsPanel } from "@/components/statistics/StatisticsPanel";
import { getLiveGameDateLabel } from "@/lib/live-world";
import economy from "@lorsain/content/economy/terena-2028";

export const dynamic = "force-dynamic";

export default async function StatisticsPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">National statistics</p>
          <h1>Conditions of Terena</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            National and provincial conditions reported for political and public use.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <span className="lo-pill">Living indicators</span>
        </div>
      </div>
      <StatisticsPanel baseline={economy} />
    </GameShell>
  );
}
