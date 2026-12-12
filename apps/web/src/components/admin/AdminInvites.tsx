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
  const [revokeTarget, setRevokeTarget] = useState<string | null>(null);
  const [confirmPassword, setConfirmPassword] = useState("");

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
    if (!confirmPassword.trim()) {
      setError("Enter your password to revoke an invite");
      return;
    }
    setBusy(inviteId);
    setError(null);
    const res = await fetch("/api/admin/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", inviteId, confirmPassword }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Revoke failed");
      return;
    }
    setRevokeTarget(null);
    setConfirmPassword("");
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
          Copy now  -  shown once: <code style={{ wordBreak: "break-all" }}>{token}</code>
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
                <td>{inv.note ?? " - "}</td>
                <td>
                  {inv.useCount}/{inv.maxUses}
                </td>
                <td>{inv.expiresAt ? inv.expiresAt.slice(0, 10) : " - "}</td>
                <td>{inv.revokedAt ? "revoked" : "active"}</td>
                <td>
                  {!inv.revokedAt ? (
                    revokeTarget === inv.id ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 180 }}>
                        <input
                          type="password"
                          autoComplete="current-password"
                          placeholder="Confirm password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="lo-btn lo-btn-primary"
                            disabled={busy === inv.id}
                            onClick={() => void revoke(inv.id)}
                          >
                            Confirm revoke
                          </button>
                          <button
                            type="button"
                            className="lo-btn lo-btn-ghost"
                            onClick={() => {
                              setRevokeTarget(null);
                              setConfirmPassword("");
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="lo-btn lo-btn-ghost"
                        disabled={busy === inv.id}
                        onClick={() => {
                          setRevokeTarget(inv.id);
                          setConfirmPassword("");
                          setError(null);
                        }}
                      >
                        Revoke
                      </button>
                    )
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
