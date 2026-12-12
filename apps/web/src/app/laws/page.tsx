import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { getDb } from "@/lib/db";
import { worldState } from "@lorsain/db/schema";
import { LEGISLATIVE_PROVISIONS } from "@lorsain/content/legislature";
import { operativeOptionLabel } from "@lorsain/db/services/operative-law";

export const dynamic = "force-dynamic";

export default async function LawsPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  const [ws] = await getDb().select().from(worldState).limit(1);
  const meta = (ws?.metadata ?? {}) as Record<string, unknown>;

  const byCategory = new Map<string, (typeof LEGISLATIVE_PROVISIONS)[number][]>();
  for (const p of LEGISLATIVE_PROVISIONS) {
    const list = byCategory.get(p.category) ?? [];
    list.push(p);
    byCategory.set(p.category, list);
  }

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Statute book</p>
        <h1>Current laws</h1>
        <p className="lo-page-sub">
          Operative legal positions for Terena. Founding provisions apply until replaced by enacted
          legislation.{" "}
          <Link href="/assembly/bills/new">Draft a bill</Link>
        </p>
      </div>
      {[...byCategory.entries()].map(([category, provisions]) => (
        <section key={category} className="lo-card" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: "1rem" }}>{category}</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {provisions.map((p) => {
              const op = operativeOptionLabel(meta, p.id);
              return (
                <li key={p.id} style={{ marginBottom: 8 }}>
                  <strong>{p.currentLawLabel}</strong>
                  <div style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                    {op.label}
                    {op.founding ? " (founding)" : op.lawTitle ? ` — ${op.lawTitle}` : ""}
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
