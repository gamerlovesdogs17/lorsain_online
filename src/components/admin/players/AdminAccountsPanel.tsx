"use client";

import { useCallback, useEffect, useState } from "react";
import { InlineError } from "@/components/ui/InlineError";
import { apiErrorText } from "@/lib/errors/catalog";
import { LocalTime } from "@/components/time/LocalTime";

interface AdministratorRow {
  userId: string;
  username: string;
  email: string;
  role: string;
  isAdmin: boolean;
  isBanned: boolean;
  usable: boolean;
  adminSince: string | null;
  createdAt: string | null;
}

interface AccountCandidate {
  userId: string;
  username: string;
  email: string;
  displayName: string;
  role: string;
  isAdmin: boolean;
  isBanned: boolean;
}

/** Admin-only: promote existing accounts to administrator and revoke access. */
export function AdminAccountsPanel() {
  const [administrators, setAdministrators] = useState<AdministratorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<AccountCandidate[] | null>(null);
  const [promoteTarget, setPromoteTarget] = useState<AccountCandidate | null>(null);
  const [promoteConfirmation, setPromoteConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<AdministratorRow | null>(null);
  const [revokeConfirmation, setRevokeConfirmation] = useState("");

  const fetchAdministrators = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/administrators");
      const data = await res.json();
      if (!res.ok) throw new Error(apiErrorText(data, "Failed to load administrators"));
      setAdministrators(data.administrators ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load administrators");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdministrators();
  }, [fetchAdministrators]);

  const usableCount = administrators.filter((row) => row.usable).length;

  async function searchAccounts() {
    const term = query.trim();
    if (term.length < 2) {
      setError("Enter at least two characters to search accounts.");
      return;
    }
    setSearching(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/admin/administrators?lookup=${encodeURIComponent(term)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(apiErrorText(data, "Account search failed"));
      setCandidates(data.accounts ?? []);
      if ((data.accounts ?? []).length === 0) {
        setError("No accounts matched that search.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Account search failed");
    } finally {
      setSearching(false);
    }
  }

  async function grantAdministrator() {
    if (!promoteTarget) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/administrators/grant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: promoteTarget.userId,
          username: promoteTarget.username,
          email: promoteTarget.email,
          confirmation: promoteConfirmation,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(apiErrorText(data, "Failed to grant administrator access"));
        return;
      }
      setMessage(data.message ?? `${promoteTarget.username} is now an administrator.`);
      setPromoteTarget(null);
      setPromoteConfirmation("");
      setCandidates(null);
      setQuery("");
      await fetchAdministrators();
    } catch {
      setError("Failed to grant administrator access");
    } finally {
      setBusy(false);
    }
  }

  async function revokeAdministrator() {
    if (!revokeTarget) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/administrators/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: revokeTarget.userId,
          username: revokeTarget.username,
          email: revokeTarget.email,
          confirmation: revokeConfirmation,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(apiErrorText(data, "Failed to revoke administrator access"));
        return;
      }
      setMessage(data.message ?? `${revokeTarget.username} is no longer an administrator.`);
      setRevokeTarget(null);
      setRevokeConfirmation("");
      await fetchAdministrators();
    } catch {
      setError("Failed to revoke administrator access");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {message && (
        <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-body text-success">
          {message}
        </p>
      )}
      <InlineError error={error} className="text-body text-error" />

      <div className="rounded-lg border border-card-border bg-card p-4">
        <h3 className="mb-1 text-body-lg font-semibold">Grant administrator access</h3>
        <p className="mb-3 text-body-sm text-muted">
          Search for an existing account, confirm its username and email, then type the username
          exactly. The account is signed out everywhere and must sign in again.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void searchAccounts();
              }
            }}
            placeholder="Username, email or display name"
            aria-label="Search accounts to promote"
            className="min-w-[220px] flex-1 rounded-lg border border-card-border bg-background px-3 py-2 text-body"
          />
          <button
            type="button"
            onClick={() => void searchAccounts()}
            disabled={searching}
            className="rounded-lg border border-card-border bg-card px-4 py-2 text-body font-medium hover:bg-card-elevated disabled:text-muted"
          >
            {searching ? "Searching..." : "Search accounts"}
          </button>
        </div>

        {candidates && candidates.length > 0 && (
          <div className="mt-3 divide-y divide-card-border rounded-lg border border-card-border">
            {candidates.map((candidate) => (
              <div
                key={candidate.userId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="font-medium">
                    {candidate.displayName} ({candidate.username})
                  </div>
                  <div className="truncate text-body-sm text-muted">{candidate.email}</div>
                  {candidate.isBanned && (
                    <div className="text-body-sm text-error">Account is banned.</div>
                  )}
                </div>
                {candidate.isAdmin ? (
                  <span className="text-body-sm text-muted">Already an administrator</span>
                ) : (
                  <button
                    type="button"
                    disabled={candidate.isBanned}
                    onClick={() => {
                      setPromoteTarget(candidate);
                      setPromoteConfirmation("");
                      setError("");
                      setMessage("");
                    }}
                    className="rounded-lg border border-card-border px-3 py-1.5 text-body-sm font-medium hover:bg-card-elevated disabled:cursor-not-allowed disabled:text-muted"
                  >
                    Choose account
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {promoteTarget && (
          <div className="mt-3 space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3">
            <p className="text-body">
              Promote <span className="font-semibold">{promoteTarget.displayName}</span> (
              {promoteTarget.username}) with email {promoteTarget.email}? This gives full
              administrator access to every control panel tool.
            </p>
            <label className="block text-body-sm text-muted" htmlFor="promote-confirmation">
              Type {promoteTarget.username} to confirm
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="promote-confirmation"
                value={promoteConfirmation}
                onChange={(event) => setPromoteConfirmation(event.target.value)}
                autoComplete="off"
                className="min-w-[200px] flex-1 rounded-lg border border-card-border bg-background px-3 py-2 text-body"
              />
              <button
                type="button"
                onClick={() => void grantAdministrator()}
                disabled={busy || promoteConfirmation.trim() !== promoteTarget.username}
                className="rounded-lg bg-primary px-4 py-2 text-body font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-card-border disabled:text-muted"
              >
                {busy ? "Granting..." : "Grant administrator access"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPromoteTarget(null);
                  setPromoteConfirmation("");
                }}
                className="rounded-lg border border-card-border px-3 py-2 text-body text-muted hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-lg border border-card-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-card-border px-4 py-3">
          <h3 className="text-body-lg font-semibold">
            Administrators ({administrators.length}, {usableCount} usable)
          </h3>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : administrators.length === 0 ? (
          <p className="px-4 py-8 text-center text-body text-muted">No administrators found.</p>
        ) : (
          <div className="divide-y divide-card-border">
            {administrators.map((admin) => {
              const isLastUsable = admin.usable && usableCount <= 1;
              return (
                <div key={admin.userId} className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-medium">{admin.username}</span>
                      <span className="ml-2 text-body-sm text-muted">{admin.email}</span>
                      <div className="mt-0.5 flex flex-wrap gap-2 text-body-sm text-muted">
                        <span
                          className={
                            admin.usable
                              ? "text-success"
                              : admin.isBanned
                                ? "text-error"
                                : "text-warning"
                          }
                        >
                          {admin.usable ? "Active" : admin.isBanned ? "Banned" : "Unusable"}
                        </span>
                        {admin.adminSince && (
                          <span>
                            Administrator since{" "}
                            <LocalTime value={admin.adminSince} options={{ dateStyle: "medium" }} />
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isLastUsable}
                      title={
                        isLastUsable
                          ? "The last usable administrator cannot be removed."
                          : undefined
                      }
                      onClick={() => {
                        setRevokeTarget(admin);
                        setRevokeConfirmation("");
                        setError("");
                        setMessage("");
                      }}
                      className="rounded-lg bg-error/10 px-3 py-1.5 text-body-sm font-medium text-error hover:bg-error/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Revoke access
                    </button>
                  </div>
                  {isLastUsable && (
                    <p className="mt-1 text-body-sm text-muted">
                      The last usable administrator cannot be removed.
                    </p>
                  )}
                  {revokeTarget?.userId === admin.userId && (
                    <div className="mt-3 space-y-2 rounded-lg border border-error/40 bg-error/5 p-3">
                      <p className="text-body">
                        Remove administrator access from {admin.username}? Active sessions end
                        immediately.
                      </p>
                      <label
                        className="block text-body-sm text-muted"
                        htmlFor={`revoke-confirmation-${admin.userId}`}
                      >
                        Type {admin.username} to confirm
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          id={`revoke-confirmation-${admin.userId}`}
                          value={revokeConfirmation}
                          onChange={(event) => setRevokeConfirmation(event.target.value)}
                          autoComplete="off"
                          className="min-w-[200px] flex-1 rounded-lg border border-card-border bg-background px-3 py-2 text-body"
                        />
                        <button
                          type="button"
                          onClick={() => void revokeAdministrator()}
                          disabled={busy || revokeConfirmation.trim() !== admin.username}
                          className="rounded-lg bg-error px-4 py-2 text-body font-medium text-white hover:bg-error/90 disabled:cursor-not-allowed disabled:bg-card-border disabled:text-muted"
                        >
                          {busy ? "Revoking..." : "Revoke administrator access"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRevokeTarget(null);
                            setRevokeConfirmation("");
                          }}
                          className="rounded-lg border border-card-border px-3 py-2 text-body text-muted hover:text-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
