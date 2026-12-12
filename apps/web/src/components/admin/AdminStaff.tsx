"use client";

import { useCallback, useEffect, useState } from "react";

type Staff = {
  id: string;
  username: string;
  role: string;
};

export function AdminStaff({ isOwner }: { isOwner: boolean }) {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [targetUsername, setTargetUsername] = useState("");
  const [role, setRole] = useState<"admin" | "moderator">("admin");
  const [reason, setReason] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/staff");
    if (!res.ok) return;
    const data = await res.json();
    setStaff(data.staff ?? []);
  }, []);

  useEffect(() => {
    load().catch(() => null);
  }, [load]);

  async function appoint() {
    setError(null);
    setStatus(null);
    const res = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "appoint",
        targetUsername,
        role,
        reason,
        confirmPassword,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed");
      return;
    }
    setStatus(`Appointed ${data.username} as ${data.role}`);
    setTargetUsername("");
    setReason("");
    setConfirmPassword("");
    await load();
  }

  async function revoke(id: string) {
    const why = window.prompt("Reason for revocation?");
    if (!why?.trim()) return;
    const password = window.prompt("Confirm with your password:");
    if (!password) return;
    setError(null);
    const res = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "revoke",
        targetAccountId: id,
        reason: why,
        confirmPassword: password,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed");
      return;
    }
    setStatus(`Revoked ${data.username}`);
    await load();
  }

  return (
    <div className="lo-card">
      <h2 style={{ fontSize: "1rem" }}>Staff</h2>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Owner can appoint or revoke admins and moderators. Owner authority cannot be removed here.
        Staff changes require password confirmation and an audited reason.
      </p>
      <table className="lo-table">
        <thead>
          <tr>
            <th>Username</th>
            <th>Role</th>
            {isOwner ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {staff.map((s) => (
            <tr key={s.id}>
              <td>{s.username}</td>
              <td>{s.role}</td>
              {isOwner ? (
                <td>
                  {s.role !== "owner" ? (
                    <button type="button" className="lo-btn lo-btn-ghost lo-btn-compact" onClick={() => revoke(s.id)}>
                      Revoke
                    </button>
                  ) : (
                    " - "
                  )}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>

      {isOwner ? (
        <div style={{ marginTop: 12 }}>
          <h3 style={{ fontSize: "0.9rem" }}>Appoint staff</h3>
          <label className="lo-field">
            <span>Username</span>
            <input
              className="lo-input"
              value={targetUsername}
              onChange={(e) => setTargetUsername(e.target.value)}
              autoComplete="off"
            />
          </label>
          <label className="lo-field">
            <span>Role</span>
            <select
              className="lo-input"
              value={role}
              onChange={(e) => setRole(e.target.value as "admin" | "moderator")}
            >
              <option value="admin">admin</option>
              <option value="moderator">moderator</option>
            </select>
          </label>
          <label className="lo-field">
            <span>Reason (audited)</span>
            <input className="lo-input" value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <label className="lo-field">
            <span>Your password</span>
            <input
              className="lo-input"
              type="password"
              autoComplete="current-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="lo-btn lo-btn-primary"
            disabled={!targetUsername.trim() || !reason.trim() || !confirmPassword}
            onClick={appoint}
          >
            Appoint
          </button>
        </div>
      ) : null}
      {status ? <p style={{ color: "var(--color-text-muted)" }}>{status}</p> : null}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
