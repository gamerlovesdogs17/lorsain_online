import { GameShell } from "@/components/shell/GameShell";
import { InstitutionalSubnav } from "@/components/shell/InstitutionalSubnav";
import { ASSEMBLY_SUBNAV } from "@/components/shell/nav-config";
import { IntroduceBillForm } from "@/components/assembly/IntroduceBillForm";
import { formatGameDate } from "@lorsain/sim-core";
import { listBills, isSittingAssemblyMember } from "@/lib/legislature";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician, getShellPlayer } from "@/lib/owned-politician";
import Link from "next/link";

export const dynamic = "force-dynamic";

function statusLabel(raw: string): string {
  return raw.replaceAll("_", " ");
}

export default async function BillsIndexPage() {
  const [live, rows, account] = await Promise.all([
    getLiveAssemblySnapshot(),
    listBills(),
    getCurrentAccount().catch(() => null),
  ]);
  const me = account ? await getOwnedPolitician(account.id) : null;
  const shellPlayer = account ? await getShellPlayer(account.id, account.username) : null;
  const sitting = me ? await isSittingAssemblyMember(me.id) : false;

  const floorStatuses = new Set(["floor", "voting", "passed_assembly", "returned"]);
  const floor = rows.filter((b) => floorStatuses.has(b.status));
  const committee = rows.filter((b) => !floorStatuses.has(b.status) && b.status !== "enacted" && b.status !== "failed");
  const enacted = rows.filter((b) => b.status === "enacted" || b.status === "failed");

  function BillTable({ title, bills }: { title: string; bills: typeof rows }) {
    return (
      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 className="lo-agenda-heading">{title}</h2>
        {bills.length === 0 ? (
          <p className="lo-agenda-empty">None right now.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="lo-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Votes</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((b) => (
                  <tr key={b.id}>
                    <td>{b.shortCode}</td>
                    <td>
                      <Link href={`/assembly/bills/${b.id}`}>{b.title}</Link>
                    </td>
                    <td>{statusLabel(b.status)}</td>
                    <td>
                      <span style={{ color: "#2f6b4f" }}>{b.yesCount ?? 0}</span>
                      {" – "}
                      <span style={{ color: "#a33" }}>{b.noCount ?? 0}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <GameShell gameDateLabel={formatGameDate(live.gameDate)} player={shellPlayer}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/assembly">National Assembly</Link>
        </p>
        <h1>Legislation</h1>
        <p className="lo-page-sub">
          Bills on the floor and earlier stages. Structured provisions alone carry mechanical effects  - 
          bill text is political expression.
        </p>
      </div>

      <InstitutionalSubnav items={ASSEMBLY_SUBNAV} label="Assembly sections" />

      <div className="lo-agenda-grid">
        <section>
          <BillTable title="On the floor" bills={floor} />
          <BillTable title="Earlier stages" bills={committee} />
          {enacted.length > 0 ? <BillTable title="Recently resolved" bills={enacted.slice(0, 12)} /> : null}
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
