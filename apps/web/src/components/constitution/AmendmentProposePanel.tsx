"use client";

import { useState } from "react";

type Alt = {
  id: string;
  label: string;
  isFounding: boolean;
  proposedClauseText: string;
  mechanicalEffects: string[];
  requiresProvincialRatification?: boolean;
};

type Subject = {
  id: string;
  subject: string;
  articleId: string;
  alternatives: Alt[];
};

export function AmendmentProposePanel({
  subjects,
  canPropose,
}: {
  subjects: Subject[];
  canPropose: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function propose(subjectId: string, alternativeId: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/constitution/amendments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "propose", subjectId, alternativeId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "Proposal failed");
      } else {
        setMessage(`Proposed. Assembly vote opened (${data.voteId?.slice(0, 8) ?? "pending"}…).`);
      }
    } catch {
      setMessage("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      {message ? (
        <p style={{ fontSize: "0.9rem", color: "var(--color-text-muted)" }}>{message}</p>
      ) : null}
      {subjects.map((s) => (
        <section key={s.id} className="lo-card">
          <h2 style={{ fontSize: "1rem" }}>
            {s.articleId.replace(/_/g, " ")} — {s.subject}
          </h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {s.alternatives.map((a) => (
              <li key={a.id} style={{ marginBottom: 10 }}>
                <strong>
                  {a.label}
                  {a.isFounding ? " (current founding)" : ""}
                </strong>
                <div style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                  {a.proposedClauseText}
                </div>
                {!a.isFounding ? (
                  <div style={{ fontSize: "0.8rem", marginTop: 4 }}>
                    Effects: {a.mechanicalEffects.join("; ")}
                    {a.requiresProvincialRatification ? " · Requires provincial ratification" : ""}
                  </div>
                ) : null}
                {!a.isFounding && canPropose ? (
                  <button
                    type="button"
                    className="lo-btn"
                    style={{ marginTop: 8 }}
                    disabled={busy}
                    onClick={() => propose(s.id, a.id)}
                  >
                    Propose amendment
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
