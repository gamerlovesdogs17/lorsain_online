import { GameShell } from "@/components/shell/GameShell";
import { formatGameDate } from "@lorsain/sim-core";
import { listBills } from "@/lib/legislature";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function BillsIndexPage() {
  const [live, rows] = await Promise.all([getLiveAssemblySnapshot(), listBills()]);

  return (
    <GameShell gameDateLabel={formatGameDate(live.gameDate)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">
          <Link href="/assembly">National Assembly</Link>
        </p>
        <h1>Legislation</h1>
        <p className="lo-page-sub">
          Player-authored narrative text is political expression. Structured provisions alone carry
          mechanical effects.
        </p>
      </div>

      <div className="lo-card">
        {rows.length === 0 ? (
          <p style={{ margin: 0, color: "var(--color-text-muted)" }}>
            No bills introduced yet. Sitting members may introduce legislation through the
            legislative API during Phase 2C playtests.
          </p>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {rows.map((b) => (
              <li
                key={b.id}
                style={{
                  padding: "12px 0",
                  borderBottom: "1px solid var(--color-border, #ddd)",
                }}
              >
                <Link href={`/assembly/bills/${b.id}`} style={{ fontWeight: 600 }}>
                  {b.shortCode}: {b.title}
                </Link>
                <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                  {b.status}
                  {b.summary ? ` · ${b.summary}` : ""}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </GameShell>
  );
}
