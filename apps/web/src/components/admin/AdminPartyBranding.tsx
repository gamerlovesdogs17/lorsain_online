"use client";

import { useEffect, useState } from "react";
import { PartyBrandingPanel } from "@/components/parties/PartyBrandingPanel";

type PartyRow = {
  id: string;
  name: string;
  shortName: string;
  colorHex: string;
  description: string | null;
};

export function AdminPartyBranding() {
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/admin/parties");
      if (!res.ok) {
        setError("Could not load parties");
        return;
      }
      const data = await res.json();
      const list = (data.parties ?? []) as PartyRow[];
      setParties(list);
      if (list[0]) setSelected(list[0].id);
    })().catch(() => setError("Could not load parties"));
  }, []);

  const party = parties.find((p) => p.id === selected) ?? null;

  return (
    <div>
      <p style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
        Override party colour, description, logo, and banner for any party.
      </p>
      <label className="lo-field" style={{ marginBottom: 12, maxWidth: 420 }}>
        <span>Party</span>
        <select
          className="lo-input"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          {parties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.shortName})
            </option>
          ))}
        </select>
      </label>
      {party ? (
        <PartyBrandingPanel
          partyId={party.id}
          colorHex={party.colorHex}
          description={party.description}
          canEdit
        />
      ) : null}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
