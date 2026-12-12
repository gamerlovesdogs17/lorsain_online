"use client";

import { useEffect, useState } from "react";

type StatusPayload = {
  status: "awaiting_launch" | "paused" | "running" | "unverified";
  label: string;
  detail: string;
  gameDateLabel: string | null;
  nextTickDueAt: string | null;
  pausedActivitiesNote: string | null;
  authenticated: boolean;
  actions: { remaining: number; granted: number } | null;
  actionsPerTick: number;
  reconcileAfterMs: number;
};

function formatRemaining(ms: number): string {
  if (ms <= 0) return "due";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function StatusIcon({ status }: { status: StatusPayload["status"] }) {
  if (status === "running") {
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
        <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="7" cy="7" r="2.2" fill="currentColor" />
      </svg>
    );
  }
  if (status === "paused") {
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
        <rect x="3.5" y="3" width="2.4" height="8" rx="0.4" fill="currentColor" />
        <rect x="8.1" y="3" width="2.4" height="8" rx="0.4" fill="currentColor" />
      </svg>
    );
  }
  if (status === "awaiting_launch") {
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
        <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M7 4 V7.5 L9.2 9.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M7 4.2 V7.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="7" cy="10" r="0.8" fill="currentColor" />
    </svg>
  );
}

export function WorldStatusBanner() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [now, setNow] = useState(() => Date.now());

  async function load() {
    const res = await fetch("/api/world/status");
    if (!res.ok) {
      setData(null);
      return;
    }
    const json = (await res.json()) as StatusPayload;
    setData(json);
    setNow(Date.now());
  }

  useEffect(() => {
    load().catch(() => null);
    const id = setInterval(() => load().catch(() => null), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!data) {
    return (
      <div className="lo-world-status lo-world-status--unknown" role="status" aria-live="polite">
        <span className="lo-world-status-label">Checking world status…</span>
      </div>
    );
  }

  const dueMs =
    data.status === "running" && data.nextTickDueAt
      ? new Date(data.nextTickDueAt).getTime() - now
      : null;

  return (
    <div
      className={`lo-world-status lo-world-status--${data.status}`}
      role="status"
      aria-live="polite"
    >
      <span className="lo-world-status-badge">
        <StatusIcon status={data.status} />
        <strong>{data.label}</strong>
      </span>
      <span className="lo-world-status-meta">
        {data.gameDateLabel ? <>In-game {data.gameDateLabel}</> : <>In-game date unavailable</>}
      </span>
      {data.status === "running" ? (
        <span className="lo-world-status-meta">
          Next month: {dueMs == null ? "unscheduled" : formatRemaining(dueMs)}
        </span>
      ) : null}
      {data.status === "paused" ? (
        <span className="lo-world-status-meta">World paused — deadlines frozen</span>
      ) : null}
      {data.status === "awaiting_launch" ? (
        <span className="lo-world-status-meta">Awaiting simulation start</span>
      ) : null}
      {data.authenticated ? (
        <span className="lo-world-status-meta">
          Actions:{" "}
          {data.actions
            ? `${data.actions.remaining} of ${data.actions.granted}`
            : `0 of ${data.actionsPerTick}`}
          {data.status === "paused" ? " (no replenishment while paused)" : ""}
        </span>
      ) : null}
      <span className="lo-world-status-detail">{data.detail}</span>
      {data.pausedActivitiesNote ? (
        <span className="lo-world-status-detail">{data.pausedActivitiesNote}</span>
      ) : null}
    </div>
  );
}
