"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type EndorsementContext = "general" | "election" | "leadership" | "legislative";

export function PoliticianActions({
  politicianId,
  slug,
  isNpc = false,
}: {
  politicianId: string;
  slug: string;
  isNpc?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [endorseContext, setEndorseContext] = useState<EndorsementContext>("general");

  async function requestEndorsement() {
    setPending(true);
    setError(null);
    setInfo(null);
    const res = await fetch("/api/commands/request-endorsement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        npcPoliticianId: politicianId,
        context: endorseContext,
      }),
    });
    setPending(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Request failed");
      return;
    }
    setInfo(data.message ?? (data.accepted ? "Endorsement secured." : "They declined."));
    router.refresh();
  }

  async function endorse(withdraw = false) {
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/endorse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toPoliticianId: politicianId, withdraw }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed");
      return;
    }
    setInfo(withdraw ? "Endorsement withdrawn." : "Endorsement recorded.");
    router.refresh();
  }

  async function alliance(end = false) {
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/alliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ withPoliticianId: politicianId, end }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed");
      return;
    }
    setInfo(end ? "Alliance ended." : "Alliance declared.");
    router.refresh();
  }

  async function blockOrMute(action: "block" | "mute") {
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/block-politician", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ politicianId, action }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed");
      return;
    }
    setInfo(`${action} applied. Does not affect elections.`);
    router.refresh();
  }

  async function report() {
    setPending(true);
    const res = await fetch("/api/commands/report-content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType: "bio",
        targetPoliticianId: politicianId,
        category: "other",
        details: "User-reported from profile",
      }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Report failed");
      return;
    }
    setInfo("Report submitted for moderation.");
  }

  return (
    <div style={{ marginTop: 16 }}>
      <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Political actions</h2>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {info ? (
        <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>{info}</p>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="button" className="lo-btn lo-btn-primary" disabled={pending} onClick={() => endorse(false)}>
          Endorse
        </button>
        {isNpc ? (
          <>
            <label className="lo-muted" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.8rem" }}>
              Request
              <select
                value={endorseContext}
                disabled={pending}
                onChange={(e) => setEndorseContext(e.target.value as EndorsementContext)}
                aria-label="Endorsement context"
                style={{
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  padding: "6px 8px",
                  background: "var(--color-bg-sunken)",
                  color: "var(--color-text-primary)",
                }}
              >
                <option value="general">general endorsement</option>
                <option value="election">election endorsement</option>
                <option value="leadership">leadership support</option>
                <option value="legislative">legislative support</option>
              </select>
            </label>
            <button
              type="button"
              className="lo-btn lo-btn-ghost"
              disabled={pending}
              onClick={() => requestEndorsement()}
            >
              Ask them
            </button>
          </>
        ) : null}
        <button type="button" className="lo-btn lo-btn-ghost" disabled={pending} onClick={() => endorse(true)}>
          Withdraw endorsement
        </button>
        <button type="button" className="lo-btn lo-btn-ghost" disabled={pending} onClick={() => alliance(false)}>
          Declare alliance
        </button>
        <button type="button" className="lo-btn lo-btn-ghost" disabled={pending} onClick={() => alliance(true)}>
          End alliance
        </button>
        <a className="lo-btn lo-btn-ghost" href={`/messages/compose?to=${slug}`}>
          Message
        </a>
        <button type="button" className="lo-btn lo-btn-ghost" disabled={pending} onClick={() => blockOrMute("mute")}>
          Mute
        </button>
        <button type="button" className="lo-btn lo-btn-ghost" disabled={pending} onClick={() => blockOrMute("block")}>
          Block
        </button>
        <button type="button" className="lo-btn lo-btn-ghost" disabled={pending} onClick={report}>
          Report
        </button>
      </div>
    </div>
  );
}
