"use client";

import { useCallback, useEffect, useState } from "react";

export type WorldLifecycleStatus = "awaiting_launch" | "paused" | "running" | "unverified";

type StatusPayload = {
  status: WorldLifecycleStatus;
};

export function useWorldLifecycle() {
  const [status, setStatus] = useState<WorldLifecycleStatus | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/world/status");
      if (!res.ok) return;
      const data = (await res.json()) as StatusPayload;
      if (data.status) setStatus(data.status);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 30_000);
    return () => clearInterval(id);
  }, [load]);

  const competitiveBlocked = status === "paused" || status === "awaiting_launch";

  return {
    status,
    competitiveBlocked,
    awaitingLaunch: status === "awaiting_launch",
    paused: status === "paused",
    running: status === "running",
    reload: load,
  };
}
