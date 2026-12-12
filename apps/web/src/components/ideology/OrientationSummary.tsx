import {
  deriveBroadOrientations,
  formatSignedDisplay,
  type BroadOrientation,
} from "@lorsain/content/stance-registry";

type Props = {
  positions: Record<string, number | null | undefined>;
  orientations?: BroadOrientation[];
  compact?: boolean;
};

/** Derived broad ideological dossier rows — never independently stored summaries. */
export function OrientationSummary({ positions, orientations, compact = false }: Props) {
  const rows = orientations ?? deriveBroadOrientations(positions);
  return (
    <div className={compact ? "lo-orient-list lo-orient-list--compact" : "lo-orient-list"}>
      {rows.map((row) => {
        const lean =
          row.display == null || Math.abs(row.display) < 0.15
            ? "neutral"
            : row.display > 0
              ? "pos"
              : "neg";
        return (
          <div
            key={row.id}
            className={`lo-orient-row lo-orient-row--${row.id} lo-orient-lean-${lean}`}
          >
            <div className="lo-orient-main">
              <span className="lo-orient-dim">{row.name}</span>
              <span className="lo-orient-label">
                {row.label}
                {row.provisional ? (
                  <span className="lo-muted" style={{ fontWeight: 400 }}>
                    {" "}
                    · provisional
                  </span>
                ) : null}
              </span>
              <span className={`lo-orient-score lo-tabular lo-ideo-score-${lean}`}>
                {formatSignedDisplay(row.display)}
              </span>
              <span className="lo-muted lo-tabular" style={{ fontSize: "0.8rem" }}>
                {row.coverage.set}/{row.coverage.total}
              </span>
            </div>
            {!compact ? <p className="lo-orient-explain">{row.explanation}</p> : null}
          </div>
        );
      })}
    </div>
  );
}
