"use client";

import { useCallback, useEffect, useState } from "react";
import { apiErrorText } from "@/lib/errors/catalog";
import { LocalTime } from "@/components/time/LocalTime";

interface TerenaWorldPreview {
  databaseName: string;
  applicationDatabaseName: string | null;
  mongoHosts: string[];
  replicaSet: string | null;
  isWritablePrimary: boolean;
  preset: string | null;
  currentTurn: number | null;
  currentYear: number | null;
  startingYear: number | null;
  isActive: boolean;
  isProcessing: boolean;
  maintenanceMode: string | null;
  counts: {
    collections: number;
    users: number;
    administrators: number;
    usableAdministrators: number;
    playerAccounts: number;
    characters: number;
    npps: number;
    electedOfficials: number;
    elections: number;
    bills: number;
  };
  offices: {
    president: string | null;
    speaker: string | null;
    assembly: {
      seatsFilled: number;
      floorLeaders: Array<{ partyName: string; name: string }>;
      whips: Array<{ partyName: string; name: string }>;
    };
    committees: Array<{ name: string; chair: string | null; members: number }>;
    ministers: Array<{ position: string; holder: string | null }>;
    governors: Array<{ provinceId: string; holder: string | null; status: string }>;
    court: { seated: number; vacancies: number; totalSeats: number };
  } | null;
  guard: { allowed: boolean; targetKind: string | null; reasons: string[] };
  backups: Array<{
    backupId: string;
    createdAt: string;
    databaseName: string;
    totalDocuments: number;
    totalBytes: number;
    collections: number;
    verified: boolean;
  }>;
  nativePreset: string;
  confirmationText: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-card-border bg-background/40 px-3 py-2">
      <div className="text-body-sm text-muted">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}

/** Admin-only native Terena world inspection, verified backup and native reset. */
export function TerenaWorldPanel({ canWrite }: { canWrite: boolean }) {
  const [preview, setPreview] = useState<TerenaWorldPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [selectedBackup, setSelectedBackup] = useState("");
  const [retainAccounts, setRetainAccounts] = useState(true);
  const [understood, setUnderstood] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [result, setResult] = useState("");
  const [resultLogs, setResultLogs] = useState<string[]>([]);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/terena-world", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(apiErrorText(data, "Failed to inspect the world"));
      setPreview(data as TerenaWorldPreview);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to inspect the world");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  async function createBackup() {
    setBackupBusy(true);
    setError("");
    setResult("");
    setResultLogs([]);
    try {
      const res = await fetch("/api/admin/terena-world/backup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(apiErrorText(data, "Backup failed"));
        return;
      }
      setResult(
        `Backup created and verified: ${data.backup.backupId} (${data.backup.totalDocuments} documents, ${formatBytes(data.backup.totalBytes)}).`
      );
      setSelectedBackup(data.backup.backupId);
      await loadPreview();
    } catch {
      setError("Backup failed");
    } finally {
      setBackupBusy(false);
    }
  }

  async function runReset() {
    if (!preview || !selectedBackup) return;
    setResetBusy(true);
    setError("");
    setResult("");
    setResultLogs([]);
    try {
      const res = await fetch("/api/admin/terena-world/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmation,
          backupId: selectedBackup,
          retainPlayerAccounts: retainAccounts,
        }),
      });
      const data = await res.json();
      setResultLogs(Array.isArray(data.logs) ? data.logs : []);
      if (!res.ok) {
        setError(apiErrorText(data, "Native reset failed"));
        await loadPreview();
        return;
      }
      setResult(String(data.message ?? "Native Terena world initialized."));
      setConfirmation("");
      setUnderstood(false);
      await loadPreview();
    } catch {
      setError("Native reset failed");
    } finally {
      setResetBusy(false);
    }
  }

  if (loading && !preview) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-card-border bg-card p-4">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <span className="text-body text-muted">Inspecting the selected world...</span>
      </div>
    );
  }

  if (!preview) {
    return (
      <div className="space-y-3 rounded-lg border border-error/40 bg-error/5 p-4">
        <p className="text-body text-error">{error || "The world preview is unavailable."}</p>
        <button
          type="button"
          onClick={() => void loadPreview()}
          className="rounded-lg border border-card-border px-3 py-1.5 text-body-sm font-medium"
        >
          Retry
        </button>
      </div>
    );
  }

  const guard = preview.guard;
  const canReset =
    canWrite &&
    guard.allowed &&
    selectedBackup.length > 0 &&
    understood &&
    confirmation.trim() === preview.confirmationText &&
    !resetBusy &&
    !preview.isProcessing;

  return (
    <div className="space-y-5">
      {!canWrite && (
        <p className="rounded-lg border border-card-border bg-card px-3 py-2 text-body-sm text-muted">
          Read-only view. Only administrators can create backups or reset the world.
        </p>
      )}
      {error && (
        <p className="rounded-lg border border-error/40 bg-error/10 px-3 py-2 text-body text-error">
          {error}
        </p>
      )}
      {result && (
        <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-body text-success">
          {result}
        </p>
      )}
      {resultLogs.length > 0 && (
        <details className="rounded-lg border border-card-border bg-card p-3 text-body-sm">
          <summary className="cursor-pointer font-medium">
            Reset log ({resultLogs.length} lines)
          </summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-muted">
            {resultLogs.join("\n")}
          </pre>
        </details>
      )}

      <section className="rounded-lg border border-card-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-body-lg font-semibold">Selected world</h3>
          <button
            type="button"
            onClick={() => void loadPreview()}
            disabled={loading}
            className="rounded-lg border border-card-border px-3 py-1.5 text-body-sm font-medium hover:bg-card-elevated disabled:text-muted"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Database" value={preview.databaseName} />
          <Stat label="Preset" value={preview.preset ?? "No world initialized"} />
          <Stat
            label="Clock"
            value={
              preview.currentTurn === null
                ? "Unavailable"
                : `Turn ${preview.currentTurn}, ${preview.currentYear ?? "unknown year"}`
            }
          />
          <Stat
            label="Turn processing"
            value={
              preview.isProcessing
                ? "Processing (reset blocked)"
                : preview.isActive
                  ? "Active"
                  : "Paused"
            }
          />
          <Stat label="Maintenance mode" value={preview.maintenanceMode ?? "off"} />
          <Stat
            label="MongoDB"
            value={
              preview.mongoHosts.length > 0
                ? `${preview.mongoHosts.join(", ")} / ${preview.replicaSet ?? "no replica set"}${
                    preview.isWritablePrimary ? " primary" : ""
                  }`
                : "Host info unavailable"
            }
          />
          <Stat
            label="Application database"
            value={preview.applicationDatabaseName ?? "Unavailable"}
          />
          <Stat label="Collections" value={preview.counts.collections} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Accounts" value={preview.counts.users} />
          <Stat label="Ordinary players" value={preview.counts.playerAccounts} />
          <Stat
            label="Administrators"
            value={`${preview.counts.administrators} (${preview.counts.usableAdministrators} usable)`}
          />
          <Stat label="Characters" value={preview.counts.characters} />
          <Stat label="NPPs" value={preview.counts.npps} />
          <Stat label="Elected officials" value={preview.counts.electedOfficials} />
          <Stat label="Elections" value={preview.counts.elections} />
          <Stat label="Bills" value={preview.counts.bills} />
        </div>
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-body-sm ${
            guard.allowed
              ? "border-success/40 bg-success/5 text-success"
              : "border-warning/40 bg-warning/5 text-warning"
          }`}
        >
          {guard.allowed ? (
            "This world meets the native reset guards."
          ) : (
            <>
              <div className="font-medium">Native reset is blocked for this world.</div>
              <ul className="mt-1 list-inside list-disc">
                {guard.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      {preview.offices && (
        <section className="rounded-lg border border-card-border bg-card p-4">
          <h3 className="mb-3 text-body-lg font-semibold">Native Terena offices</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="President" value={preview.offices.president ?? "Vacant"} />
            <Stat label="Speaker" value={preview.offices.speaker ?? "Vacant"} />
            <Stat label="Assembly seats filled" value={preview.offices.assembly.seatsFilled} />
            <Stat
              label="Constitutional Court"
              value={`${preview.offices.court.seated} of ${preview.offices.court.totalSeats} seated, ${preview.offices.court.vacancies} vacant`}
            />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <h4 className="mb-1 text-body font-semibold">Assembly leadership</h4>
              {preview.offices.assembly.floorLeaders.length === 0 &&
              preview.offices.assembly.whips.length === 0 ? (
                <p className="text-body-sm text-muted">No Floor Leaders or Whips recorded.</p>
              ) : (
                <ul className="space-y-1 text-body-sm">
                  {preview.offices.assembly.floorLeaders.map((leader) => (
                    <li key={`fl-${leader.partyName}`}>
                      Floor Leader {leader.name} ({leader.partyName})
                    </li>
                  ))}
                  {preview.offices.assembly.whips.map((whip) => (
                    <li key={`whip-${whip.partyName}`}>
                      Whip {whip.name} ({whip.partyName})
                    </li>
                  ))}
                </ul>
              )}
              <h4 className="mt-3 mb-1 text-body font-semibold">Committee chairs</h4>
              {preview.offices.committees.length === 0 ? (
                <p className="text-body-sm text-muted">No committees recorded.</p>
              ) : (
                <ul className="space-y-1 text-body-sm">
                  {preview.offices.committees.map((committee) => (
                    <li key={committee.name}>
                      {committee.name}: {committee.chair ?? "No chair"} ({committee.members}{" "}
                      members)
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4 className="mb-1 text-body font-semibold">Ministers</h4>
              {preview.offices.ministers.length === 0 ? (
                <p className="text-body-sm text-muted">No ministerial records.</p>
              ) : (
                <ul className="space-y-1 text-body-sm">
                  {preview.offices.ministers.map((minister) => (
                    <li key={minister.position}>
                      {minister.position}: {minister.holder ?? "Vacant"}
                    </li>
                  ))}
                </ul>
              )}
              <h4 className="mt-3 mb-1 text-body font-semibold">
                Provincial Governors ({preview.offices.governors.length})
              </h4>
              {preview.offices.governors.length === 0 ? (
                <p className="text-body-sm text-muted">No governor records.</p>
              ) : (
                <ul className="grid gap-1 text-body-sm sm:grid-cols-2">
                  {preview.offices.governors.map((governor) => (
                    <li key={governor.provinceId}>
                      {governor.provinceId}: {governor.holder ?? "Vacant"} ({governor.status})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="rounded-lg border border-card-border bg-card p-4">
        <h3 className="mb-1 text-body-lg font-semibold">Pre-reset backup</h3>
        <p className="mb-3 text-body-sm text-muted">
          The backup writes every collection to local storage as Extended JSON and verifies each
          file digest and document count. A reset requires a verified backup of the unchanged world.
        </p>
        <button
          type="button"
          onClick={() => void createBackup()}
          disabled={!canWrite || backupBusy || preview.isProcessing}
          className="rounded-lg bg-primary px-4 py-2 text-body font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-card-border disabled:text-muted"
        >
          {backupBusy ? "Creating and verifying backup..." : "Create and verify backup"}
        </button>
        {preview.backups.length > 0 && (
          <div className="mt-4">
            <h4 className="mb-2 text-body font-semibold">Recent backups</h4>
            <div className="divide-y divide-card-border rounded-lg border border-card-border">
              {preview.backups.map((backup) => (
                <label
                  key={backup.backupId}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-body-sm"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="terena-reset-backup"
                      checked={selectedBackup === backup.backupId}
                      onChange={() => setSelectedBackup(backup.backupId)}
                      disabled={!canWrite}
                    />
                    <span>
                      <span className="font-medium">{backup.backupId}</span>{" "}
                      <span className="text-muted">
                        {backup.databaseName}, {backup.totalDocuments} documents,{" "}
                        {formatBytes(backup.totalBytes)}, {backup.collections} collections
                      </span>
                    </span>
                  </span>
                  <LocalTime
                    value={backup.createdAt}
                    options={{ dateStyle: "medium", timeStyle: "short" }}
                  />
                </label>
              ))}
            </div>
            <p className="mt-1 text-body-sm text-muted">
              The server re-verifies the chosen backup and confirms the world has not changed before
              any data is removed.
            </p>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-error/40 bg-error/5 p-4">
        <h3 className="mb-1 text-body-lg font-semibold">Initialize native Terena world</h3>
        <p className="mb-3 text-body-sm text-muted">
          This clears the current game world and rebuilds the native Terena opening at Turn 1,
          January 2028. The world starts paused, and maintenance mode stays on until you review it.
          Administrator accounts are always kept.
        </p>
        <fieldset className="mb-3 space-y-2">
          <legend className="mb-1 text-body font-semibold">Ordinary player accounts</legend>
          <label className="flex items-start gap-2 text-body">
            <input
              type="radio"
              name="retain-accounts"
              checked={retainAccounts}
              onChange={() => setRetainAccounts(true)}
              disabled={!canWrite}
            />
            <span>Keep ordinary player accounts. Characters are retired and kept in history.</span>
          </label>
          <label className="flex items-start gap-2 text-body">
            <input
              type="radio"
              name="retain-accounts"
              checked={!retainAccounts}
              onChange={() => setRetainAccounts(false)}
              disabled={!canWrite}
            />
            <span>
              Delete ordinary player accounts and characters. Staff and banned accounts are kept.
            </span>
          </label>
        </fieldset>
        <ul className="mb-3 list-inside list-disc space-y-1 text-body-sm text-muted">
          <li>Officials, elections, bills, parties and world records are cleared and reseeded.</li>
          <li>Account audit records, moderation records and community content are preserved.</li>
          <li>
            A verified backup is required. If anything fails, maintenance stays on and the backup is
            your restore point.
          </li>
        </ul>
        <label className="mb-2 flex items-start gap-2 text-body">
          <input
            type="checkbox"
            checked={understood}
            onChange={(event) => setUnderstood(event.target.checked)}
            disabled={!canWrite}
          />
          <span>
            I understand this replaces the selected world and cannot be undone in the interface.
          </span>
        </label>
        <label className="mb-2 block text-body-sm text-muted" htmlFor="terena-reset-confirmation">
          Type {preview.confirmationText} to confirm
        </label>
        <input
          id="terena-reset-confirmation"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          autoComplete="off"
          disabled={!canWrite}
          className="mb-3 w-full max-w-sm rounded-lg border border-card-border bg-background px-3 py-2 text-body"
        />
        <div>
          <button
            type="button"
            onClick={() => void runReset()}
            disabled={!canReset}
            className="rounded-lg bg-error px-4 py-2 text-body font-medium text-white hover:bg-error/90 disabled:cursor-not-allowed disabled:bg-card-border disabled:text-muted"
          >
            {resetBusy ? "Initializing native Terena world..." : "Initialize native Terena world"}
          </button>
        </div>
      </section>
    </div>
  );
}
