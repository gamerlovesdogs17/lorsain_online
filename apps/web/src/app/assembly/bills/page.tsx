import { GameShell } from "@/components/shell/GameShell";
import { IntroduceBillForm } from "@/components/assembly/IntroduceBillForm";
import { formatGameDate } from "@lorsain/sim-core";
import { listBills, isSittingAssemblyMember } from "@/lib/legislature";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function BillsIndexPage() {
  const [live, rows, account] = await Promise.all([
    getLiveAssemblySnapshot(),
    listBills(),
    getCurrentAccount().catch(() => null),
  ]);
  const me = account ? await getOwnedPolitician(account.id) : null;
  const sitting = me ? await isSittingAssemblyMember(me.id) : false;

  return (
    <GameShell gameDateLabel={formatGameDate(live.gameDate)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/assembly">National Assembly</Link>
        </p>
        <h1>Legislation</h1>
        <p className="lo-page-sub">
          Narrative text is political expression. Structured provisions alone carry mechanical effects.
        </p>
      </div>

      <div className="lo-agenda-grid">
        <section>
          <div className="lo-card" style={{ marginBottom: 16 }}>
            <h2 className="lo-agenda-heading">Current bills</h2>
            {rows.length === 0 ? (
              <p className="lo-agenda-empty">No bills introduced yet.</p>
            ) : (
              <ul className="lo-agenda-list">
                {rows.map((b) => (
                  <li key={b.id} className="lo-agenda-item">
                    <span className="lo-agenda-kind">{b.status}</span>
                    <Link href={`/assembly/bills/${b.id}`} className="lo-agenda-title">
                      {b.shortCode}: {b.title}
                    </Link>
                    <span className="lo-agenda-detail">{b.summary ?? "No summary"}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
        <aside>
          <section className="lo-agenda-panel">
            <h2 className="lo-agenda-heading">Introduce</h2>
            <IntroduceBillForm enabled={sitting} />
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
