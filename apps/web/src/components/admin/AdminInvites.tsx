"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type AdminInviteRow = {
  id: string;
  note: string | null;
  maxUses: number;
  useCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export function AdminInvites({ invites }: { invites: AdminInviteRow[] }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function create() {
    setPending(true);
    setError(null);
    setToken(null);
    const res = await fetch("/api/admin/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: note.trim() || undefined, maxUses: 1 }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Could not create invite");
      return;
    }
    setToken(typeof data.token === "string" ? data.token : null);
    setNote("");
    router.refresh();
  }

  async function revoke(inviteId: string) {
    setBusy(inviteId);
    setError(null);
    const res = await fetch("/api/admin/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", inviteId }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Revoke failed");
      return;
    }
    router.refresh();
  }

  return (
    <div>
      <form
        className="lo-form"
        style={{ marginBottom: 16, maxWidth: 480 }}
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label className="lo-field">
          <span>Note (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </label>
        <button type="submit" className="lo-btn lo-btn-primary" disabled={pending}>
          {pending ? "Creating…" : "Create invite"}
        </button>
      </form>
      {token ? (
        <p className="lo-card" style={{ marginBottom: 16, fontSize: "0.85rem" }}>
          Copy now — shown once: <code style={{ wordBreak: "break-all" }}>{token}</code>
        </p>
      ) : null}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {invites.length === 0 ? (
        <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No invites yet.</p>
      ) : (
        <table className="lo-table">
          <thead>
            <tr>
              <th>Note</th>
              <th>Uses</th>
              <th>Expires</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {invites.map((inv) => (
              <tr key={inv.id}>
                <td>{inv.note ?? "—"}</td>
                <td>
                  {inv.useCount}/{inv.maxUses}
                </td>
                <td>{inv.expiresAt ? inv.expiresAt.slice(0, 10) : "—"}</td>
                <td>{inv.revokedAt ? "revoked" : "active"}</td>
                <td>
                  {!inv.revokedAt ? (
                    <button
                      type="button"
                      className="lo-btn lo-btn-ghost"
                      disabled={busy === inv.id}
                      onClick={() => void revoke(inv.id)}
                    >
                      Revoke
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
