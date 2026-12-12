"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function CreateMvpElection() {
  const router = useRouter();
  const [constituencyId, setConstituencyId] = useState("C001");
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
      <label style={{ fontSize: "0.85rem" }}>
        Constituency{" "}
        <input
          className="lo-input"
          style={{ width: 80, display: "inline-block" }}
          value={constituencyId}
          onChange={(e) => setConstituencyId(e.target.value.toUpperCase())}
          maxLength={5}
        />
      </label>
      <button type="button" className="lo-btn lo-btn-primary" disabled={pending} onClick={create}>
        Open MVP by-election
      </button>
      {error ? (
        <span className="lo-form-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
