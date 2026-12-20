"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { CanonicalIssue } from "@/lib/countries/ter/politics/rules";
import { formatScore } from "@/lib/ui/numbers";

export function PlatformEditor({
  issues,
  positions,
  canEdit,
  endpoint,
  comparePositions,
  compareLabel,
  onSaved,
  heading = "16-issue platform",
  subheading,
}: {
  issues: CanonicalIssue[];
  positions: Record<string, number>;
  canEdit: boolean;
  endpoint: string;
  comparePositions?: Record<string, number> | null;
  compareLabel?: string;
  onSaved?: (positions: Record<string, number>) => void;
  heading?: string;
  subheading?: ReactNode;
}) {
  const [values, setValues] = useState<Record<string, number>>(positions);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setValues(positions);
  }, [positions]);

  const changed = useMemo(
    () =>
      issues.some(
        (issue) => Math.abs((values[issue.id] ?? 0) - (positions[issue.id] ?? 0)) > 0.001
      ),
    [issues, values, positions]
  );

  async function handleSave() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ positions: values }),
      });
      const data = (await res.json()) as {
        positions?: Record<string, number>;
        error?: string;
      };
      if (!res.ok || !data.positions) {
        setError(data.error ?? "Could not save the platform.");
        return;
      }
      setValues(data.positions);
      setMessage("Platform saved.");
      onSaved?.(data.positions);
    } catch {
      setError("Could not save the platform.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="lr-section-title">{heading}</h3>
          {subheading ? <p className="lr-meta mt-1">{subheading}</p> : null}
        </div>
        {canEdit ? (
          <div className="flex items-center gap-2">
            {message ? <span className="text-xs text-[var(--lr-muted)]">{message}</span> : null}
            {error ? <span className="text-xs text-error">{error}</span> : null}
            <button
              type="button"
              className="lr-btn lr-btn-sm lr-btn-primary"
              disabled={!changed || saving}
              onClick={() => void handleSave()}
            >
              {saving ? "Saving..." : "Save platform"}
            </button>
          </div>
        ) : (
          <span className="lr-meta">Read only. The chair may revise positions.</span>
        )}
      </div>
      <div className="lr-table-wrap">
        <table className="lr-table">
          <thead>
            <tr>
              <th scope="col">Issue</th>
              <th scope="col">Low to high</th>
              {comparePositions ? (
                <th scope="col" className="text-right">
                  {compareLabel ?? "Compare"}
                </th>
              ) : null}
              <th scope="col" className="text-right">
                Value
              </th>
            </tr>
          </thead>
          <tbody>
            {issues.map((issue) => {
              const value = values[issue.id] ?? 0;
              const compare = comparePositions?.[issue.id];
              return (
                <tr key={issue.id}>
                  <th
                    scope="row"
                    className="max-w-[280px] pr-4 align-top"
                    style={{ whiteSpace: "normal" }}
                  >
                    <div className="font-medium">{issue.name}</div>
                    <div className="mt-0.5 text-xs font-normal text-[var(--lr-muted)]">
                      {issue.description}
                    </div>
                    <div className="mt-1 text-[11px] font-normal text-[var(--lr-muted)]">
                      Low: {issue.low} · High: {issue.high}
                    </div>
                  </th>
                  <td className="align-middle">
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={value}
                      disabled={!canEdit}
                      aria-label={`${issue.name} position`}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setValues((current) => ({ ...current, [issue.id]: next }));
                        setMessage(null);
                      }}
                      className="w-full min-w-24 accent-[var(--lr-accent-ink)] disabled:opacity-60"
                    />
                  </td>
                  {comparePositions ? (
                    <td className="text-right align-middle tabular-nums">
                      {typeof compare === "number" ? formatScore(compare, 2) : "-"}
                    </td>
                  ) : null}
                  <td className="w-16 text-right align-middle font-semibold tabular-nums">
                    {formatScore(value, 2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
