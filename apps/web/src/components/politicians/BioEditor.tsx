"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function BioEditor({ initialBio }: { initialBio: string }) {
  const router = useRouter();
  const [bio, setBio] = useState(initialBio);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setMessage(null);
    const res = await fetch("/api/politicians/me/bio", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bio }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMessage(typeof data.error === "string" ? data.error : "Could not save bio");
      return;
    }
    setMessage("Biography saved.");
    router.refresh();
  }

  return (
    <div id="profile" style={{ marginTop: 12 }}>
      <label className="lo-field">
        <span>Public biography</span>
        <textarea
          className="lo-input"
          rows={4}
          maxLength={500}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
        />
      </label>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <button type="button" className="lo-btn lo-btn-primary lo-btn-compact" disabled={pending} onClick={() => void save()}>
          {pending ? "Saving…" : "Save biography"}
        </button>
        {message ? <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>{message}</span> : null}
      </div>
    </div>
  );
}
