"use client";

/**
 * Party electoral targeting priorities — leadership desk.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0 (party-hub organisational patterns)
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";

export type PriorityRow = { constituencyId: string; weight: number; note?: string };

export function PartyPrioritiesPanel({
  partyId,
  canEdit,
  initial,
  constituencyOptions,
}: {
  partyId: string;
  canEdit: boolean;
  initial: PriorityRow[];
  constituencyOptions: Array<{ id: string; label: string }>;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<PriorityRow[]>(
    initial.length
      ? initial
      : constituencyOptions.slice(0, 3).map((c, i) => ({
          constituencyId: c.id,
          weight: Number((0.9 - i * 0.2).toFixed(2)),
        })),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/set-party-priorities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partyId, priorities: rows.filter((r) => r.constituencyId) }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Save failed");
      return;
    }
    router.refresh();
  }

  return (
    <section className="lo-card" style={{ marginBottom: 16 }}>
      <p className="lo-eyebrow">Electoral priorities</p>
      <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-serif)", fontSize: "1.1rem" }}>
        Where the party contests hardest
      </h2>
      <p className="lo-muted" style={{ marginTop: 0 }}>
        Leadership sets constituency weights. NPCs may use these when choosing races; humans remain
        free to file where eligible.
      </p>

      {!canEdit ? (
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {(initial.length ? initial : rows).map((r) => (
            <li key={r.constituencyId}>
              {constituencyOptions.find((c) => c.id === r.constituencyId)?.label ??
                constituencyDisplayName(r.constituencyId)}
              {" · "}
              {Math.round(r.weight * 100)}%
            </li>
          ))}
          {initial.length === 0 && rows.length === 0 ? (
            <li className="lo-muted">No priorities published yet.</li>
          ) : null}
        </ul>
      ) : (
        <>
          {rows.map((r, idx) => (
            <div
              key={idx}
              style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8, alignItems: "end" }}
            >
              <label style={{ fontSize: "0.85rem", flex: "1 1 180px" }}>
                Constituency
                <select
                  className="lo-input"
                  value={r.constituencyId}
                  onChange={(e) => {
                    const next = [...rows];
                    next[idx] = { ...r, constituencyId: e.target.value };
                    setRows(next);
                  }}
                  style={{ display: "block", width: "100%", marginTop: 4 }}
                >
                  {constituencyOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ fontSize: "0.85rem", width: 100 }}>
                Weight
                <input
                  className="lo-input"
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={r.weight}
                  onChange={(e) => {
                    const next = [...rows];
                    next[idx] = { ...r, weight: Number(e.target.value) };
                    setRows(next);
                  }}
                  style={{ display: "block", width: "100%", marginTop: 4 }}
                />
              </label>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="lo-btn lo-btn-ghost lo-btn-compact"
              disabled={pending || rows.length >= 12}
              onClick={() =>
                setRows([
                  ...rows,
                  {
                    constituencyId: constituencyOptions[0]?.id ?? "",
                    weight: 0.4,
                  },
                ])
              }
            >
              Add seat
            </button>
            <button
              type="button"
              className="lo-btn lo-btn-primary lo-btn-compact"
              disabled={pending}
              onClick={save}
            >
              {pending ? "Saving…" : "Publish priorities"}
            </button>
          </div>
        </>
      )}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
