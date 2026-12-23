"use client";

import { useCallback, useEffect, useState } from "react";
import { LocalTime } from "@/components/time/LocalTime";

interface GateStatus {
  blocked: boolean;
  code?: string;
  reason?: string;
  state?: UpgradeState | null;
}

interface UpgradeState {
  status: "running" | "failed" | "completed";
  activeMigrationId?: string | null;
  ownerId?: string | null;
  startedAt?: string | null;
  updatedAt?: string | null;
  completedAt?: string | null;
  failedAt?: string | null;
  error?: string | null;
  appVersion?: string | null;
  worldSchemaVersion?: number | null;
  lastFailure?: { migrationId: string | null; error: string; failedAt: string | null } | null;
  failureClearedAt?: string | null;
  failureClearedBy?: string | null;
  failureClearReason?: string | null;
}

interface LockStatus {
  ownerId: string;
  acquiredAt?: string | null;
  expiresAt?: string | null;
  host?: string | null;
  pid?: number | null;
}

interface MaintenanceStatus {
  enabled: boolean;
  reason?: string | null;
  since?: string | null;
  actor?: string | null;
  endedAt?: string | null;
}

interface WorldStatus {
  gate: GateStatus;
  lock: LockStatus | null;
  maintenance: MaintenanceStatus | null;
  schema: { world: number | null; supported: number };
  migrations: {
    registered: number;
    applied: number;
    pendingIds: string[];
    totalPending: number;
    recent: Array<{ id: string; completedAt: string | null; notes: string[] }>;
  };
  generatedAt: string;
}

function statusTone(blocked: boolean): string {
  return blocked
    ? "border-red-500/30 bg-red-500/10 text-red-400"
    : "border-green-500/30 bg-green-500/10 text-green-400";
}

export function MigrationsTab() {
  const [status, setStatus] = useState<WorldStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/migrations/world-status", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setStatus(data as WorldStatus);
      else setMessage({ type: "error", text: data?.error || "Failed to load upgrade status" });
    } catch {
      setMessage({ type: "error", text: "Network error while loading upgrade status" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 30000);
    return () => clearInterval(timer);
  }, [refresh]);

  const runAction = async (action: "maintenance-on" | "maintenance-off" | "clear-failure") => {
    const promptText =
      action === "maintenance-on"
        ? "Enter world maintenance mode? Turns will be refused until maintenance is ended. Give a reason:"
        : action === "maintenance-off"
          ? "End world maintenance mode? Turns will resume on the next scheduled turn. Give a reason:"
          : "Clear the failed upgrade journal entry? Only do this after the failed migration has been fixed or the partial state has been repaired. Give a reason:";
    const reason = window.prompt(promptText);
    if (reason === null) return;
    if (reason.trim().length < 3) {
      setMessage({ type: "error", text: "A reason of at least 3 characters is required." });
      return;
    }
    if (
      !window.confirm(
        action === "maintenance-on"
          ? "Confirm: block turn processing with maintenance mode."
          : action === "maintenance-off"
            ? "Confirm: end maintenance mode and allow turns again."
            : "Confirm: clear the failed upgrade state and allow turns again."
      )
    )
      return;

    setBusy(action);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/migrations/world-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason: reason.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatus(data as WorldStatus);
        setMessage({
          type: "success",
          text:
            action === "maintenance-on"
              ? "World maintenance mode enabled."
              : action === "maintenance-off"
                ? "World maintenance mode ended."
                : "Upgrade failure journal cleared.",
        });
      } else {
        setMessage({ type: "error", text: data?.error || "Action failed" });
      }
    } catch {
      setMessage({ type: "error", text: "Network error while updating upgrade state" });
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return <p className="text-body text-muted">Loading world upgrade status...</p>;
  }

  if (!status) {
    return (
      <div className="space-y-3">
        <p className="text-body text-red-400">Upgrade status is not available.</p>
        {message ? <p className="text-body-sm text-muted">{message.text}</p> : null}
        <button
          type="button"
          onClick={() => void refresh()}
          className="min-h-[44px] rounded-lg border border-card-border px-4 py-2 text-body"
        >
          Retry
        </button>
      </div>
    );
  }

  const state = status.gate.state ?? null;
  const maintenanceOn = status.maintenance?.enabled === true;
  const failed = state?.status === "failed";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-heading font-semibold">Migrations and upgrades</h2>
        <p className="mt-1 text-body text-muted">
          Persistent-world upgrade state. Turns are blocked while an upgrade is in progress, the
          last migration failed, the world is in maintenance mode, or the world schema is newer than
          this application.
        </p>
      </div>

      {message && (
        <div
          className={`rounded-lg p-4 text-body ${
            message.type === "success"
              ? "border border-green-500/30 bg-green-500/10 text-green-400"
              : "border border-red-500/30 bg-red-500/10 text-red-400"
          }`}
          role="status"
        >
          {message.text}
        </div>
      )}

      <div className={`rounded-xl border p-5 ${statusTone(status.gate.blocked)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">
            Turn gate: {status.gate.blocked ? "Turns blocked" : "Turns allowed"}
          </h3>
          {status.gate.code ? (
            <span className="rounded-full border border-current px-2.5 py-0.5 text-body-sm font-medium">
              {status.gate.code}
            </span>
          ) : null}
        </div>
        {status.gate.reason ? <p className="mt-1 text-body">{status.gate.reason}</p> : null}
        {!status.gate.blocked ? (
          <p className="mt-1 text-body-sm opacity-80">
            The upgrade journal is healthy and no new schema incompatibility is recorded.
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-card-border bg-card p-5">
          <h3 className="font-medium">Upgrade journal</h3>
          <dl className="mt-3 space-y-1.5 text-body-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Status</dt>
              <dd className="font-medium">{state?.status ?? "No journal yet"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Active migration</dt>
              <dd className="font-mono text-right">{state?.activeMigrationId ?? "None"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">World schema</dt>
              <dd className="font-medium">
                {status.schema.world ?? "Legacy"} (supported up to {status.schema.supported})
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Last completed</dt>
              <dd>{state?.completedAt ? <LocalTime value={state.completedAt} /> : "Never"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Last runner</dt>
              <dd className="text-right">{state?.ownerId ?? "Unknown"}</dd>
            </div>
          </dl>
          {state?.lastFailure ? (
            <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-body-sm text-red-400">
              <p className="font-medium">
                Last failed migration: {state.lastFailure.migrationId ?? "unknown"}
              </p>
              <p className="mt-1 break-words">{state.lastFailure.error}</p>
              {state.failureClearedAt ? (
                <p className="mt-1 text-muted">
                  Cleared {state.failureClearedBy ?? "by an operator"} and recorded as manual
                  recovery.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-card-border bg-card p-5">
          <h3 className="font-medium">Maintenance and lease</h3>
          <dl className="mt-3 space-y-1.5 text-body-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Maintenance mode</dt>
              <dd className="font-medium">{maintenanceOn ? "Enabled" : "Off"}</dd>
            </div>
            {status.maintenance?.reason ? (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Reason</dt>
                <dd className="text-right">{status.maintenance.reason}</dd>
              </div>
            ) : null}
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Upgrade lease</dt>
              <dd className="text-right">
                {status.lock
                  ? `${status.lock.ownerId} until ${status.lock.expiresAt ?? "unknown"}`
                  : "None"}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Registry</dt>
              <dd className="font-medium">
                {status.migrations.applied} of {status.migrations.registered} applied
              </dd>
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            {maintenanceOn ? (
              <button
                type="button"
                onClick={() => void runAction("maintenance-off")}
                disabled={busy !== null}
                className="min-h-[44px] rounded-lg border border-card-border bg-background px-4 py-2 text-body font-medium disabled:opacity-50"
              >
                {busy === "maintenance-off" ? "Working..." : "End maintenance mode"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void runAction("maintenance-on")}
                disabled={busy !== null}
                className="min-h-[44px] rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-body font-medium text-yellow-400 disabled:opacity-50"
              >
                {busy === "maintenance-on" ? "Working..." : "Enter maintenance mode"}
              </button>
            )}
            {failed ? (
              <button
                type="button"
                onClick={() => void runAction("clear-failure")}
                disabled={busy !== null}
                className="min-h-[44px] rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-body font-medium text-red-400 disabled:opacity-50"
              >
                {busy === "clear-failure" ? "Working..." : "Clear failure journal"}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {status.migrations.pendingIds.length > 0 ? (
        <div className="rounded-xl border border-card-border bg-card p-5">
          <h3 className="font-medium">
            Pending registry migrations ({status.migrations.totalPending})
          </h3>
          <p className="mt-1 text-body-sm text-muted">
            Apply pending migrations from a maintenance or deploy window with{" "}
            <code className="font-mono">npm run migrate</code> after a verified backup. A dry run is
            available with <code className="font-mono">npm run migrate:dry-run</code>.
          </p>
          <ul className="mt-3 space-y-1 font-mono text-body-sm">
            {status.migrations.pendingIds.slice(0, 40).map((id) => (
              <li key={id}>{id}</li>
            ))}
            {status.migrations.pendingIds.length > 40 ? (
              <li className="text-muted">...and {status.migrations.pendingIds.length - 40} more</li>
            ) : null}
          </ul>
        </div>
      ) : null}

      <div className="rounded-xl border border-card-border bg-card p-5">
        <h3 className="font-medium">Recently completed migrations</h3>
        {status.migrations.recent.length === 0 ? (
          <p className="mt-2 text-body-sm text-muted">No migration markers recorded yet.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-body-sm">
            {status.migrations.recent.map((row) => (
              <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono">{row.id}</span>
                <span className="text-muted">
                  {row.completedAt ? <LocalTime value={row.completedAt} /> : "Time not recorded"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-4 text-body text-yellow-400">
        <p className="font-medium">Recovery procedure</p>
        <p className="mt-1">
          Failed and interrupted upgrades block turn processing automatically. Fix the environment
          or migration, then complete recovery from the command line before reopening turns:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-body-sm">
          <li>npm run migrate -- --status</li>
          <li>npm run migrate -- --only=&lt;migration-id&gt; --recover-interrupted</li>
          <li>npm run migrate -- --only=&lt;migration-id&gt; --recover-failed</li>
          <li>npm run migrate -- --status (or this panel) to verify recovery</li>
        </ul>
        <p className="mt-2">
          Take and verify a backup before applying migrations. Marker deletion is not offered here:
          every marker records a migration that actually completed.
        </p>
      </div>
    </div>
  );
}
