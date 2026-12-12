"use client";

import { useEffect, useState } from "react";

type Props = { baseline: Record<string, unknown> };

type Observation = {
  indicator: string;
  label: string;
  value: number;
  unit: string;
  gameDate: string;
};

const LABELS: Record<string, { label: string; unit: string }> = {
  output: { label: "Economic output index", unit: "index" },
  employment: { label: "Employment index", unit: "index" },
  price: { label: "Price level index", unit: "index" },
  real_wage: { label: "Real wages index", unit: "index" },
  housing: { label: "Housing cost index", unit: "index" },
  confidence: { label: "Business and consumer confidence", unit: "index" },
  fiscal_pressure: { label: "Fiscal pressure", unit: "index" },
};

export function StatisticsPanel({ baseline }: Props) {
  const [rows, setRows] = useState<Observation[]>([]);
  const national = (baseline.national ?? {}) as Record<string, number>;
  const keyMap: Record<string, string> = {
    output_index: "output",
    employment_index: "employment",
    price_index: "price",
    real_wage_index: "real_wage",
    housing_index: "housing",
    confidence_index: "confidence",
    fiscal_pressure: "fiscal_pressure",
  };

  useEffect(() => {
    fetch("/api/statistics/latest")
      .then((r) => r.json())
      .then((d) => setRows(d.observations ?? []))
      .catch(() => setRows([]));
  }, []);

  const display =
    rows.length > 0
      ? rows
      : Object.entries(national)
          .filter(([, v]) => typeof v === "number")
          .map(([k, v]) => {
            const indicator = keyMap[k] ?? k;
            return {
              indicator,
              label: LABELS[indicator]?.label ?? k.replaceAll("_", " "),
              value: v as number,
              unit: LABELS[indicator]?.unit ?? "index",
              gameDate: "baseline",
            };
          });

  return (
    <div className="lo-card">
      <h2 style={{ fontSize: "1rem" }}>National overview</h2>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        {rows.length
          ? "Latest simulated observations."
          : "Canonical starting indices (live monthly history appears after the world advances)."}
      </p>
      <table className="lo-table">
        <thead>
          <tr>
            <th>Indicator</th>
            <th>Value</th>
            <th>Unit</th>
            <th>As of</th>
          </tr>
        </thead>
        <tbody>
          {display.map((r) => (
            <tr key={r.indicator}>
              <td>{r.label}</td>
              <td>{typeof r.value === "number" ? r.value.toFixed(1) : r.value}</td>
              <td>{r.unit}</td>
              <td>{r.gameDate}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
