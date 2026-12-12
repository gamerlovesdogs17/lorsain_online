import { GameShell } from "@/components/shell/GameShell";
import { StatisticsPanel } from "@/components/statistics/StatisticsPanel";
import { getLiveGameDateLabel } from "@/lib/live-world";
import economy from "@lorsain/content/economy/terena-2028";

export const dynamic = "force-dynamic";

export default async function StatisticsPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">National statistics</p>
        <h1>Conditions of Terena</h1>
        <p className="lo-page-sub">
          National and provincial conditions reported for political and public use.
        </p>
      </div>
      <StatisticsPanel baseline={economy} />
    </GameShell>
  );
}
