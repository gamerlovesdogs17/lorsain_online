"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchJson } from "@/lib/observability/fetchJson";

interface BoardSummary {
  authenticated: boolean;
  actionCount: number;
  crises: Array<{ status: string; viewerCanAct: boolean }>;
}

/**
 * Compact pointer from the personal Actions page to the Situation Room. It
 * shows only when there is a crisis on record, and it never repeats the crisis
 * decisions themselves.
 */
export function SituationRoomLink() {
  const [summary, setSummary] = useState<{ active: number; actions: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await fetchJson<BoardSummary>("/api/crises/board", {
          feature: "situation-room-link",
          cache: "no-store",
        });
        if (cancelled || !data || !Array.isArray(data.crises)) return;
        const active = data.crises.filter((row) => row.status === "active").length;
        if (active === 0 && data.crises.length === 0) return;
        setSummary({ active, actions: data.actionCount ?? 0 });
      } catch {
        // The link is optional; a failed load leaves it hidden.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!summary) return null;

  return (
    <article className="order-3 rounded-lg border border-card-border bg-background/40 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-body font-semibold text-foreground">Situation Room</p>
          <p className="text-body-sm text-muted">
            {summary.active > 0
              ? `${summary.active} active ${summary.active === 1 ? "crisis" : "crises"}${
                  summary.actions > 0
                    ? ` · ${summary.actions} ${summary.actions === 1 ? "response" : "responses"} open to you`
                    : ""
                }`
              : "No active crises. Recent records are in the archive."}
          </p>
        </div>
        <Link href="/situation-room" className="lr-btn lr-btn-secondary lr-btn-sm">
          Open Situation Room
        </Link>
      </div>
    </article>
  );
}
