"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Option = { id: string; name: string; province: string };

export function RelocateHome({
  currentId,
  options,
}: {
  currentId: string | null;
  options: Option[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(currentId ?? "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function relocate() {
    if (!value || value === currentId) return;
    if (
      !window.confirm(
        "Relocate your political home? This does not move an Assembly seat or change active candidacies. No electoral penalty is applied under current rules.",
      )
    ) {
      return;
    }
    setPending(true);
    setMessage(null);
    const res = await fetch("/api/politicians/me/relocate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ homeConstituencyId: value }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setMessage(typeof data.error === "string" ? data.error : "Relocation failed");
      return;
    }
    setMessage("Home constituency updated.");
    router.refresh();
  }

  return (
    <div id="home" style={{ marginTop: 16 }}>
      <h3 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>Home constituency</h3>
      <p style={{ margin: "0 0 8px", fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
        Relocation updates where your career is based. It does not transfer seats or bypass election
        rules. The optional local support penalty stays off by default.
      </p>
      <label className="lo-field">
        <span>New home</span>
        <select value={value} onChange={(e) => setValue(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} · {o.province}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="lo-btn lo-btn-ghost lo-btn-compact"
        style={{ marginTop: 8 }}
        disabled={pending || !value || value === currentId}
        onClick={() => void relocate()}
      >
        {pending ? "Updating…" : "Confirm relocation"}
      </button>
      {message ? (
        <p style={{ margin: "8px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>{message}</p>
      ) : null}
    </div>
  );
}
