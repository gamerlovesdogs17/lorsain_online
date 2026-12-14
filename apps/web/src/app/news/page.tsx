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
        <h1 style={{ fontFamily: "var(--font-serif)", margin: "4px 0 8px", fontSize: "clamp(1.8rem, 3.5vw, 2.4rem)" }}>
          The Terena Chronicle
        </h1>
        <p className="lo-paper-masthead-lead">
          Political newspaper of the Republic of Terena. Lead national developments, government and
          Assembly business, party affairs, and brief organizational updates — drawn only from the
          public political record.
        </p>
        <p className="lo-meta" style={{ marginTop: 12 }}>
          Edition date follows the fictional calendar · <Link href="/">Home</Link>
          {" · "}
          <Link href="/history">Historical record</Link>
          {" · "}
          <Link href="/assembly">Assembly</Link>
        </p>
      </section>

      <PoliticalNewsFeed limit={28} />
    </GameShell>
  );
}
