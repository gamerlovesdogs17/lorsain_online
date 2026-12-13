import {
  deriveBroadOrientations,
  formatSignedDisplay,
  type BroadOrientation,
} from "@lorsain/content/stance-registry";

type Props = {
  positions: Record<string, number | null | undefined>;
  orientations?: BroadOrientation[];
  /** Optional second set overlaid for comparison (same dimensions). */
  compare?: {
    label: string;
    positions: Record<string, number | null | undefined>;
    color?: string;
  };
  primaryLabel?: string;
  primaryColor?: string;
};

function meterPct(display: number | null): number | null {
  if (display == null || !Number.isFinite(display)) return null;
  // Map −10..+10 → 0..100
  return ((Math.max(-10, Math.min(10, display)) + 10) / 20) * 100;
}

/**
 * Visual ideology meters answering: where does this politician or party sit on
 * Terena's four broad orientations? Optional overlay for comparisons.
 */
export function OrientationMeters({
  positions,
  orientations,
  compare,
  primaryLabel = "Primary",
  primaryColor = "var(--color-accent)",
}: Props) {
  const rows = orientations ?? deriveBroadOrientations(positions);
  const compareRows = compare
    ? deriveBroadOrientations(compare.positions)
    : null;
  const compareById = new Map((compareRows ?? []).map((r) => [r.id, r]));

  return (
    <div className="lo-viz-orient" role="group" aria-label="Ideological orientations">
      {rows.map((row) => {
        const pct = meterPct(row.display);
        const other = compareById.get(row.id);
        const otherPct = meterPct(other?.display ?? null);
        return (
          <div key={row.id} className="lo-viz-orient-row">
            <div className="lo-viz-orient-head">
              <span className="lo-viz-orient-name">{row.name}</span>
              <span className="lo-viz-orient-value lo-tabular">
                {row.label}
                {row.display != null ? ` (${formatSignedDisplay(row.display)})` : ""}
                {row.provisional ? " · provisional" : ""}
              </span>
            </div>
            <div className="lo-viz-orient-track" aria-hidden>
              <span className="lo-viz-orient-mid" />
              {pct != null ? (
                <span
                  className="lo-viz-orient-marker"
                  style={{ left: `${pct}%`, background: primaryColor }}
                  title={`${primaryLabel}: ${formatSignedDisplay(row.display)}`}
                />
              ) : null}
              {otherPct != null ? (
                <span
                  className="lo-viz-orient-marker lo-viz-orient-marker--compare"
                  style={{
                    left: `${otherPct}%`,
                    background: compare?.color ?? "var(--color-text-muted)",
                  }}
                  title={`${compare?.label}: ${formatSignedDisplay(other!.display)}`}
                />
              ) : null}
            </div>
            <div className="lo-viz-orient-poles">
              <span>−</span>
              <span>0</span>
              <span>+</span>
            </div>
            {compare && other ? (
              <p className="lo-viz-orient-compare-note">
                {compare.label}: {other.label}
                {other.display != null ? ` (${formatSignedDisplay(other.display)})` : ""}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
