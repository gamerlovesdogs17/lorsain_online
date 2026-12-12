import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { getDb } from "@/lib/db";
import { worldState } from "@lorsain/db/schema";
import {
  LEGISLATIVE_PROVISIONS,
  listProvisionCategories,
  provisionsByCategory,
} from "@lorsain/content/legislature";
import { operativeOptionId, operativeOptionLabel } from "@lorsain/db/services/operative-law";

export const dynamic = "force-dynamic";

export default async function LawsPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  const [ws] = await getDb().select().from(worldState).limit(1);
  const meta = (ws?.metadata ?? {}) as Record<string, unknown>;
  const byCategory = provisionsByCategory();
  const categories = listProvisionCategories();

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Statute book</p>
        <h1>Current laws</h1>
        <p className="lo-page-sub">
          Each topic shows the rule in force today, then the main alternatives the Assembly can
          enact. Founding baselines apply until replaced.{" "}
          <Link href="/assembly/bills/new">Draft a bill</Link>
          {" · "}
          <Link href="/assembly">Assembly</Link>
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <p style={{ margin: "0 0 8px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Browse by title category. Alternatives listed under each topic are what the Assembly can
          enact  -  no hidden coefficients are shown here.
        </p>
        <nav className="lo-laws-toc" aria-label="Law categories">
          {categories.map((category) => (
            <a key={category} href={`#law-${slugify(category)}`} className="lo-btn lo-btn-ghost lo-btn-compact">
              {category}
            </a>
          ))}
        </nav>
      </div>

      {categories.map((category) => {
        const provisions = byCategory[category] ?? [];
        return (
          <section
            key={category}
            id={`law-${slugify(category)}`}
            className="lo-card lo-laws-section"
          >
            <h2>{category}</h2>
            <div className="lo-laws-list">
              {provisions.map((p) => {
                const current = operativeOptionLabel(meta, p.id);
                const currentId = operativeOptionId(meta, p.id);
                const alternatives = p.options.filter((o) => o.id !== currentId);
                return (
                  <article key={p.id} className="lo-law-row">
                    <header className="lo-law-row-head">
                      <h3>{p.currentLawLabel}</h3>
                      <span className="lo-law-badge">
                        {current.founding ? "Founding" : "Enacted"}
                      </span>
                    </header>
                    <p className="lo-law-current">
                      <span className="lo-law-kicker">In force</span>
                      {current.label}
                      {current.lawTitle ? (
                        <span className="lo-law-source"> · {current.lawTitle}</span>
                      ) : null}
                    </p>
                    {alternatives.length > 0 ? (
                      <p className="lo-law-alts">
                        <span className="lo-law-kicker">Other options</span>
                        {alternatives.map((o) => o.label).join(" · ")}
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}

      <p className="lo-field-hint" style={{ marginTop: 8 }}>
        {LEGISLATIVE_PROVISIONS.length} statutory topics across {categories.length} categories.
      </p>
    </GameShell>
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
