"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const LEVELS = ["off", "minimal", "standard", "full"] as const;

export function AdminNpcAutonomy({
  initialLevel,
}: {
  initialLevel: string;
}) {
  const router = useRouter();
  const [level, setLevel] = useState(initialLevel || "standard");
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setMsg(null);
    const res = await fetch("/api/admin/npc-autonomy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level }),
    });
    setPending(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMsg(data.error ?? "Save failed");
      return;
    }
    setMsg(`Autonomy set to ${data.level}.`);
    router.refresh();
  }

  return (
    <section className="lo-card" style={{ marginTop: 16 }}>
      <h2 style={{ fontSize: "1rem" }}>NPC autonomy</h2>
      <p className="lo-muted" style={{ fontSize: "0.85rem" }}>
        Controls monthly career, relationship, legislative attention, and campaign filing for NPCs.
        Does not convert humans or wipe records when disabled.
      </p>
      <label className="lo-field" style={{ display: "block", marginTop: 8 }}>
        <span className="lo-field-label">Level</span>
        <select
          className="lo-input"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          disabled={pending}
        >
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="lo-btn lo-btn-primary lo-btn-compact"
        style={{ marginTop: 8 }}
        disabled={pending}
        onClick={() => save()}
      >
        Save autonomy
      </button>
      {msg ? <p className="lo-muted" style={{ marginTop: 8 }}>{msg}</p> : null}
    </section>
  );
}
