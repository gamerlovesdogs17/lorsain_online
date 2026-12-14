import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { PoliticalNewsFeed } from "@/components/news/PoliticalNewsFeed";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { worldState } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function NewsPage() {
  const db = getDb();
  const ws = await db.select().from(worldState).limit(1);
  const gameDate = ws[0]?.gameDate ?? SCENARIO_START_DATE;
  const account = await getCurrentAccount().catch(() => null);
  const player = account ? await getShellPlayer(account.id, account.username) : null;

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)} player={player}>
      <section className="lo-paper-masthead" aria-label="Terena political journal">
        <p className="lo-eyebrow">The Terena Chronicle</p>
        <h1 style={{ fontFamily: "var(--font-serif)", margin: "4px 0 8px" }}>Political news</h1>
        <p className="lo-paper-masthead-lead">
          Authoritative reporting from the living republic — elections, government, parties, and the
          Assembly. Developments are drawn from the public political record.
        </p>
        <p className="lo-meta" style={{ marginTop: 12 }}>
          <Link href="/">Home</Link>
          {" · "}
          <Link href="/history">Historical record</Link>
          {" · "}
          <Link href="/assembly">Assembly</Link>
        </p>
      </section>

      <PoliticalNewsFeed limit={24} />
    </GameShell>
  );
}
