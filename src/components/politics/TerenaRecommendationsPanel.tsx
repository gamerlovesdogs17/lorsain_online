"use client";

import { useEffect, useState } from "react";
import type { BillRecommendations } from "@/lib/countries/ter/politics/billRecommendations";
import { formatScore } from "@/lib/ui/numbers";

const STANCE_CLASS: Record<string, string> = {
  support: "border-success/40 bg-success/10 text-success",
  oppose: "border-error/40 bg-error/10 text-error",
  neutral: "border-card-border bg-background/60 text-muted",
};

function StanceBadge({ stance }: { stance: string }) {
  const label = stance === "support" ? "Support" : stance === "oppose" ? "Oppose" : "Neutral";
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-body-sm font-semibold ${STANCE_CLASS[stance] ?? STANCE_CLASS.neutral}`}
    >
      {label}
    </span>
  );
}

export function TerenaRecommendationsPanel({ billId }: { billId: string }) {
  const [data, setData] = useState<BillRecommendations | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/congress/bills/${billId}/recommendations`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("failed");
        return (await res.json()) as BillRecommendations;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [billId]);

  if (failed || !data) return null;

  if (!data.signal) {
    return (
      <div className="min-w-0 rounded-xl border border-card-border bg-card p-5 space-y-2">
        <h3 className="text-body-lg font-semibold">Party and faction recommendations</h3>
        <p className="text-body-sm text-muted">
          Bill signal: {data.signalLabel}. This bill does not map clearly to the Terena 16-issue
          platform axes, so parties and factions have no recommendation to issue. Individual
          politicians remain free to vote as they choose.
        </p>
      </div>
    );
  }

  return (
    <div className="min-w-0 rounded-xl border border-card-border bg-card p-5 space-y-4">
      <div>
        <h3 className="text-body-lg font-semibold">Party and faction recommendations</h3>
        <p className="mt-1 text-body-sm text-muted">
          Bill signal: {data.signalLabel}. Terena parties and factions publish recommendations from
          their 16-issue platforms. They shift NPC voting within bounded limits and never bind your
          vote.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-body-sm">
          <thead>
            <tr className="border-b border-card-border/60 text-left text-body-sm text-muted">
              <th scope="col" className="py-2 pr-3 font-medium">
                Party
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Recommendation
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Alignment
              </th>
            </tr>
          </thead>
          <tbody>
            {data.parties.map((row) => (
              <tr key={row.id} className="border-b border-card-border/30 last:border-0">
                <th scope="row" className="py-2 pr-3 font-medium">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: row.color }}
                    />
                    {row.name}
                  </span>
                </th>
                <td className="py-2 pr-3">
                  <StanceBadge stance={row.stance} />
                </td>
                <td className="py-2 text-right tabular-nums text-muted">
                  {formatScore(row.alignment, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.factions.length > 0 ? (
        <details>
          <summary className="cursor-pointer text-body font-medium">
            Faction recommendations ({data.factions.length})
          </summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="border-b border-card-border/60 text-left text-body-sm text-muted">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Faction
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Party
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Recommendation
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Alignment
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.factions.map((row) => (
                  <tr key={row.id} className="border-b border-card-border/30 last:border-0">
                    <th scope="row" className="py-2 pr-3 font-medium">
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: row.color }}
                        />
                        {row.name}
                      </span>
                    </th>
                    <td className="py-2 pr-3 text-muted">{row.parentPartyName ?? "-"}</td>
                    <td className="py-2 pr-3">
                      <StanceBadge stance={row.stance} />
                    </td>
                    <td className="py-2 text-right tabular-nums text-muted">
                      {formatScore(row.alignment, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}
