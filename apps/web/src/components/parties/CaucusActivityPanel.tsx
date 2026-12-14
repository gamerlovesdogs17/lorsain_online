"use client";

/**
 * Caucus organizational recommendations — soft influence on NPC caucus members.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 */
import { useState } from "react";

export type CaucusActivityPanelProps = {
  factionId: string;
  factionName: string;
  canManage: boolean;
  billOptions?: Array<{ id: string; label: string }>;
  initialStance?: "support" | "oppose" | "watch";
  initialBillId?: string | null;
  initialNote?: string | null;
};

export function CaucusActivityPanel({
  factionId,
  factionName,
  canManage,
  billOptions = [],
  initialStance = "watch",
  initialBillId = null,
  initialNote = null,
}: CaucusActivityPanelProps) {
  const [stance, setStance] = useState(initialStance);
  const [billId, setBillId] = useState(initialBillId ?? "");
  const [note, setNote] = useState(initialNote ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/commands/set-caucus-recommendation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          factionId,
          billId: billId || null,
          stance,
          note: note || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(typeof data.error === "string" ? data.error : "Could not save");
        return;
      }
      setMessage("Recommendation published. It soft-biases NPC caucus members only.");
    } catch {
      setMessage("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="lo-card lo-caucus-activity" aria-labelledby={`caucus-act-${factionId}`}>
      <h3 id={`caucus-act-${factionId}`} style={{ marginTop: 0, fontFamily: "var(--font-serif)" }}>
        {factionName} · caucus activity
      </h3>
      <p className="lo-muted" style={{ fontSize: "0.88rem", marginTop: 0 }}>
        Recommendations guide affiliated NPC legislators. They do not cast human votes or override
        the whip.
      </p>
      {canManage ? (
        <div className="lo-caucus-activity-form">
          <label>
            Stance
            <select
              className="lo-input"
              value={stance}
              onChange={(e) => setStance(e.target.value as typeof stance)}
            >
              <option value="support">Support</option>
              <option value="oppose">Oppose</option>
              <option value="watch">Watch</option>
            </select>
          </label>
          {billOptions.length > 0 ? (
            <label>
              Bill
              <select
                className="lo-input"
                value={billId}
                onChange={(e) => setBillId(e.target.value)}
              >
                <option value="">General attention</option>
                {billOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label>
            Note
            <input
              className="lo-input"
              value={note}
              maxLength={160}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional"
            />
          </label>
          <button type="button" className="lo-btn lo-btn-primary lo-btn-compact" disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Publish recommendation"}
          </button>
        </div>
      ) : (
        <p className="lo-muted" style={{ fontSize: "0.88rem" }}>
          Current stance: <strong>{initialStance}</strong>
          {initialBillId ? " · bill-linked" : ""}
          {initialNote ? ` — ${initialNote}` : ""}
        </p>
      )}
      {message ? (
        <p role="status" style={{ fontSize: "0.88rem" }}>
          {message}
        </p>
      ) : null}
    </section>
  );
}
