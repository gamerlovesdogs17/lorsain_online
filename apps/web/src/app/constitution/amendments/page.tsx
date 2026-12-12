import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { getLiveGameDateLabel } from "@/lib/live-world";
import {
  AMENDMENT_SUBJECTS,
  amendmentSubjectsByArticle,
} from "@lorsain/content/constitution/amendments";

export const dynamic = "force-dynamic";

export default async function ConstitutionAmendmentsPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  const byArticle = amendmentSubjectsByArticle();

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Supreme law</p>
        <h1>Amendment catalogue</h1>
        <p className="lo-page-sub">
          Subjects that may be proposed as constitutional amendments. Ratification (Assembly
          supermajority and, where required, provincial consent) is recorded when a proposal is
          advanced.{" "}
          <Link href="/constitution">Read the Constitution</Link>
        </p>
      </div>

      {Object.entries(byArticle).map(([articleId, subjects]) => (
        <section key={articleId} className="lo-card" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: "1rem" }}>{articleId.replace(/_/g, " ")}</h2>
          {subjects.map((s) => (
            <div key={s.id} style={{ marginBottom: 16 }}>
              <h3 style={{ fontSize: "0.95rem", marginBottom: 6 }}>{s.subject}</h3>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {s.alternatives.map((a) => (
                  <li key={a.id} style={{ marginBottom: 8 }}>
                    <strong>
                      {a.label}
                      {a.isFounding ? " (current)" : ""}
                    </strong>
                    <div style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                      {a.proposedClauseText}
                    </div>
                    {!a.isFounding ? (
                      <div style={{ fontSize: "0.8rem", marginTop: 4 }}>
                        Effects: {a.mechanicalEffects.join("; ")}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}

      <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
        Catalogue entries: {AMENDMENT_SUBJECTS.length} subjects. Full ratification workflows ship as
        proposals clear institutional thresholds.
      </p>
    </GameShell>
  );
}
