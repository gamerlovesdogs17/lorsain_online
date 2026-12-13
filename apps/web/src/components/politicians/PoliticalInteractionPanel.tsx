/**
 * Political interaction panel — adapted from AHD InfluencePanelShared / InfluenceQueue patterns.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 *
 * Restyled for Lorsain Concept B; uses public relationship bands only.
 */
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type EndorsementContext = "general" | "election" | "leadership" | "legislative";
type CommitmentContext = "legislative" | "leadership" | "campaign" | "organizational" | "policy";

export function PoliticalInteractionPanel({
  politicianId,
  slug,
  isNpc = false,
  relationshipLabel,
  relationshipDetail,
}: {
  politicianId: string;
  slug: string;
  isNpc?: boolean;
  relationshipLabel?: string | null;
  relationshipDetail?: string | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [endorseContext, setEndorseContext] = useState<EndorsementContext>("general");
  const [commitContext, setCommitContext] = useState<CommitmentContext>("legislative");

  async function post(path: string, body: Record<string, unknown>) {
    setPending(true);
    setError(null);
    setInfo(null);
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Request failed");
      return;
    }
    setInfo(data.message ?? "Recorded.");
    router.refresh();
  }

  return (
    <section className="lo-influence-panel">
      <header className="lo-influence-panel-head">
        <div>
          <p className="lo-eyebrow">Political interaction</p>
          <h2 className="lo-influence-title">Requests & commitments</h2>
        </div>
        {relationshipLabel ? (
          <div className="lo-influence-standing">
            <span className="lo-influence-standing-label">Standing</span>
            <span className="lo-influence-standing-value">{relationshipLabel}</span>
            {relationshipDetail ? (
              <span className="lo-muted" style={{ fontSize: "0.75rem" }}>
                {relationshipDetail}
              </span>
            ) : null}
          </div>
        ) : null}
      </header>

      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {info ? (
        <p className="lo-muted" style={{ fontSize: "0.85rem" }} role="status">
          {info}
        </p>
      ) : null}

      <div className="lo-influence-queue">
        <div className="lo-influence-item">
          <div>
            <strong>Public endorsement</strong>
            <p className="lo-muted" style={{ margin: "4px 0 0", fontSize: "0.82rem" }}>
              Costs 1 political action. Context shapes how it is recorded.
            </p>
          </div>
          <div className="lo-influence-item-actions">
            <select
              value={endorseContext}
              disabled={pending}
              onChange={(e) => setEndorseContext(e.target.value as EndorsementContext)}
              aria-label="Endorsement context"
            >
              <option value="general">General</option>
              <option value="election">Election</option>
              <option value="leadership">Leadership</option>
              <option value="legislative">Legislative</option>
            </select>
            <button
              type="button"
              className="lo-btn lo-btn-primary lo-btn-compact"
              disabled={pending}
              onClick={() =>
                post("/api/commands/endorse", {
                  toPoliticianId: politicianId,
                })
              }
            >
              Endorse them
            </button>
            {isNpc ? (
              <button
                type="button"
                className="lo-btn lo-btn-ghost lo-btn-compact"
                disabled={pending}
                onClick={() =>
                  post("/api/commands/request-endorsement", {
                    npcPoliticianId: politicianId,
                    context: endorseContext,
                  })
                }
              >
                Ask them (1 AP)
              </button>
            ) : null}
          </div>
        </div>

        {isNpc ? (
          <div className="lo-influence-item">
            <div>
              <strong>Political commitment</strong>
              <p className="lo-muted" style={{ margin: "4px 0 0", fontSize: "0.82rem" }}>
                Explicit support that can influence their later decisions. Costs 1 AP.
              </p>
            </div>
            <div className="lo-influence-item-actions">
              <select
                value={commitContext}
                disabled={pending}
                onChange={(e) => setCommitContext(e.target.value as CommitmentContext)}
                aria-label="Commitment context"
              >
                <option value="legislative">Legislative support</option>
                <option value="leadership">Leadership support</option>
                <option value="campaign">Campaign cooperation</option>
                <option value="organizational">Organizational</option>
                <option value="policy">Policy</option>
              </select>
              <button
                type="button"
                className="lo-btn lo-btn-ghost lo-btn-compact"
                disabled={pending}
                onClick={() =>
                  post("/api/commands/request-commitment", {
                    npcPoliticianId: politicianId,
                    context: commitContext,
                  })
                }
              >
                Request commitment
              </button>
            </div>
          </div>
        ) : null}

        <div className="lo-influence-item">
          <div>
            <strong>Alliance & correspondence</strong>
            <p className="lo-muted" style={{ margin: "4px 0 0", fontSize: "0.82rem" }}>
              Declarative alliance or private political message.
            </p>
          </div>
          <div className="lo-influence-item-actions">
            <button
              type="button"
              className="lo-btn lo-btn-ghost lo-btn-compact"
              disabled={pending}
              onClick={() =>
                post("/api/commands/alliance", { withPoliticianId: politicianId })
              }
            >
              Declare alliance
            </button>
            <a className="lo-btn lo-btn-ghost lo-btn-compact" href={`/messages/compose?to=${slug}`}>
              Message
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
