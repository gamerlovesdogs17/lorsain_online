"use client";

import { useEffect, useState } from "react";

type ClockPayload = {
  serverNow: string;
  gameDateLabel: string | null;
  paused: boolean;
  nextTickDueAt: string | null;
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

export function GameClock() {
  const [data, setData] = useState<ClockPayload | null>(null);
  const [now, setNow] = useState(() => Date.now());

  async function load() {
    const res = await fetch("/api/me/clock");
    if (!res.ok) {
      setData(null);
      return;
    }
    const json = (await res.json()) as ClockPayload;
    setData(json);
    setNow(Date.now());
  }

  useEffect(() => {
    load().catch(() => null);
    const id = setInterval(() => load().catch(() => null), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!data) return null;

  const dueMs =
    data.nextTickDueAt && !data.paused
      ? new Date(data.nextTickDueAt).getTime() - now
      : null;

  return (
    <div
      className="lo-game-clock"
      aria-live="polite"
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "10px 14px",
        alignItems: "center",
        fontSize: "0.78rem",
        color: "var(--color-text-muted)",
        padding: "6px 0",
      }}
    >
      <span>
        <strong style={{ color: "var(--color-text)" }}>{data.gameDateLabel ?? "Unknown date"}</strong>
      </span>
      <span>{data.paused ? "Paused" : "Running"}</span>
      <span>
        Next month:{" "}
        {data.paused ? "frozen" : dueMs == null ? "unscheduled" : formatRemaining(dueMs)}
      </span>
      <span>
        Actions:{" "}
        {data.actions
          ? `${data.actions.remaining} of ${data.actions.granted}`
          : `0 of ${data.actionsPerTick}`}
        {data.paused ? " (no replenishment while paused)" : " (replenish on next month)"}
      </span>
    </div>
  );
}
