"use client";

/**
 * Interest-group interaction desk — request endorsements from catalogue orgs.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

import { useState } from "react";

export type InterestGroupOption = {
  id: string;
  name: string;
  category: string;
  summary: string;
  influenceWeight: number;
};

export type InterestGroupsPanelProps = {
  groups: InterestGroupOption[];
  existing?: Array<{ groupId: string; status: string; alignment: number }>;
};

export function InterestGroupsPanel({ groups, existing = [] }: InterestGroupsPanelProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [localExisting, setLocalExisting] = useState(existing);

  async function request(groupId: string) {
    setBusy(groupId);
    setMessage(null);
    try {
      const res = await fetch("/api/commands/request-interest-group-endorsement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(typeof data.error === "string" ? data.error : "Request failed");
        return;
      }
      setLocalExisting((prev) => [
        ...prev.filter((e) => e.groupId !== groupId),
        {
          groupId,
          status: data.accepted ? "endorsed" : "declined",
          alignment: Number(data.alignment ?? 0),
        },
      ]);
      setMessage(
        typeof data.message === "string"
          ? data.message
          : data.status === "endorsed"
            ? "Endorsement secured — campaign intensity and public profile may benefit."
            : data.status === "declined"
              ? "The organization declined for now. Alignment and standing still matter."
              : "Interest-group request recorded.",
      );
    } catch {
      setMessage("Network error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="lo-card" style={{ marginBottom: 12 }} aria-labelledby="ig-desk-h">
      <h2 id="ig-desk-h" className="lo-agenda-heading">
        Interest groups
      </h2>
      <p className="lo-agenda-panel-lead">
        Seek organisational support. Alignment with their priorities matters more than raw standing.
        Decisions are recorded once — they are not farmable.
      </p>
      {message ? (
        <p role="status" style={{ fontSize: "0.9rem", marginBottom: 10 }}>
          {message}
        </p>
      ) : null}
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
        {groups.map((g) => {
          const prior = localExisting.find((e) => e.groupId === g.id);
          return (
            <li
              key={g.id}
              style={{
                borderTop: "1px solid color-mix(in srgb, var(--lo-border, #334) 70%, transparent)",
                paddingTop: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <strong>{g.name}</strong>
                  <span style={{ opacity: 0.7, marginLeft: 8, fontSize: "0.85rem" }}>
                    {g.category}
                  </span>
                  <p style={{ margin: "4px 0 0", fontSize: "0.9rem", opacity: 0.85 }}>{g.summary}</p>
                  {prior ? (
                    <p style={{ margin: "4px 0 0", fontSize: "0.85rem" }}>
                      Status: <strong>{prior.status}</strong>
                      {Number.isFinite(prior.alignment)
                        ? ` · alignment ${(prior.alignment * 100).toFixed(0)}%`
                        : null}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="lo-btn"
                  disabled={Boolean(busy) || Boolean(prior)}
                  onClick={() => request(g.id)}
                >
                  {busy === g.id ? "Requesting…" : prior ? "Recorded" : "Request endorsement"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
