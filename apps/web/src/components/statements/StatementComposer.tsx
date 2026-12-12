"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function StatementComposer({ canPartyComms }: { canPartyComms: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"public" | "party" | "government">("public");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/publish-statement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body, audience }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed");
      return;
    }
    setBody("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="lo-card" style={{ marginBottom: 16 }}>
      <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Political statement</h2>
      <p style={{ margin: "0 0 10px", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
        In-character wording is preserved. Mark government notices clearly when speaking for the
        executive.
      </p>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <label className="lo-label" htmlFor="stmt-body">
        Statement
      </label>
      <textarea
        id="stmt-body"
        className="lo-input"
        rows={3}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={2000}
        required
      />
      <div style={{ display: "flex", gap: 12, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
        <label style={{ fontSize: "0.85rem" }}>
          <input
            type="radio"
            name="audience"
            checked={audience === "public"}
            onChange={() => setAudience("public")}
          />{" "}
          Public
        </label>
        {canPartyComms ? (
          <label style={{ fontSize: "0.85rem" }}>
            <input
              type="radio"
              name="audience"
              checked={audience === "party"}
              onChange={() => setAudience("party")}
            />{" "}
            Party announcement
          </label>
        ) : null}
        <label style={{ fontSize: "0.85rem" }}>
          <input
            type="radio"
            name="audience"
            checked={audience === "government"}
            onChange={() => setAudience("government")}
          />{" "}
          Government notice
        </label>
        <button type="submit" className="lo-btn lo-btn-primary" disabled={pending || !body.trim()}>
          Publish
        </button>
      </div>
    </form>
  );
}
