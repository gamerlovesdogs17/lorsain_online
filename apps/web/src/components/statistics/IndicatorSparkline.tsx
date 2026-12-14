/** Compact historical sparkline reused by national statistics and ministry panels. */

export type SparkPoint = {
  gameDate: string;
  tickIndex?: number;
  value: number;
  source?: string;
};

function formatDateLabel(iso: string): string {
  if (!iso || iso === "baseline" || iso === "-") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m] = iso.split("-");
    const months = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    return `${months[Number(m) - 1] ?? m} ${y}`;
  }
  return iso;
}

export function changeOverPeriod(points: SparkPoint[]): string | null {
  if (points.length < 2) return null;
  const first = points[0]!.value;
  const last = points.at(-1)!.value;
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  const delta = last - first;
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(1)} over the charted period`;
}

export function IndicatorSparkline({
  points,
  label,
  height = 72,
}: {
  points: SparkPoint[];
  label: string;
  height?: number;
}) {
  if (points.length < 2) {
    return (
      <p className="lo-muted" style={{ margin: "6px 0 0", fontSize: "0.8rem" }}>
        Longer series needed for a trend chart.
      </p>
    );
  }

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const rawSpan = Math.max(0.01, max - min);
  const pad = Math.max(rawSpan * 0.08, Math.abs(max) * 0.05, 0.2);
  const yMin = min - pad * 0.15;
  const yMax = max + pad * 0.15;
  const span = Math.max(0.01, yMax - yMin);
  const w = 280;
  const h = height;
  const padL = 4;
  const padR = 4;
  const padT = 6;
  const padB = 6;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const xAt = (i: number) => padL + (i / (points.length - 1)) * innerW;
  const yAt = (v: number) => padT + innerH - ((v - yMin) / span) * innerH;
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(p.value).toFixed(1)}`)
    .join(" ");
  const start = formatDateLabel(points[0]!.gameDate);
  const end = formatDateLabel(points.at(-1)!.gameDate);
  const change = changeOverPeriod(points);

  return (
    <figure className="lo-indicator-spark" style={{ margin: "8px 0 0" }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        height={h}
        role="img"
        aria-label={`${label} history`}
      >
        <path
          d={d}
          fill="none"
          stroke="var(--color-accent, #2a5a8a)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <figcaption className="lo-muted" style={{ fontSize: "0.75rem", marginTop: 2 }}>
        {start && end ? `${start} → ${end}` : null}
        {change ? ` · ${change}` : null}
      </figcaption>
    </figure>
  );
}
