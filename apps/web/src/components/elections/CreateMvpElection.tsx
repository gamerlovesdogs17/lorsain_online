"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { listNamedConstituencies } from "@lorsain/content/geographic-names";

export function CreateMvpElection() {
  const router = useRouter();
  const options = useMemo(() => listNamedConstituencies(), []);
  const [constituencyId, setConstituencyId] = useState(options[0]?.id ?? "C001");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function create() {
    setPending(true);
    setError(null);
    const res = await fetch("/api/elections/create-mvp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ constituencyId }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Failed to open contest");
      return;
    }
    router.push(`/campaign/${data.election.id}`);
    router.refresh();
  }

  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <label style={{ fontSize: "0.9rem" }}>
        Constituency{" "}
        <select
          className="lo-input"
          style={{ display: "inline-block", minWidth: 200 }}
          value={constituencyId}
          onChange={(e) => setConstituencyId(e.target.value)}
        >
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="lo-btn lo-btn-primary" disabled={pending} onClick={create}>
        Open by-election
      </button>
      {error ? (
        <span className="lo-form-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
