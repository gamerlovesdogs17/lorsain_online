type ShareRow = {
  key: string;
  label: string;
  share: number;
  color?: string | null;
};

type Props = {
  rows: ShareRow[];
  /** Absolute scale (default) vs relative to leader. */
  mode?: "absolute" | "relative";
  title?: string;
  emptyNote?: string;
};

/**
 * Horizontal share bars for polling averages or election results.
 * Answers: which parties lead published polling, and by how much?
 */
export function PollingShareBars({
  rows,
  mode = "absolute",
  title,
  emptyNote = "No published figures yet.",
}: Props) {
  if (rows.length === 0) {
    return <p className="lo-muted">{emptyNote}</p>;
  }
  const max = Math.max(...rows.map((r) => r.share), mode === "absolute" ? 0.01 : 0.0001);

  return (
    <div className="lo-viz-poll" role="list" aria-label={title ?? "Polling shares"}>
      {title ? <h3 className="lo-viz-poll-title">{title}</h3> : null}
      {rows.map((r) => {
        const pct = r.share * 100;
        const widthPct =
          mode === "relative"
            ? Math.max(2, (r.share / max) * 100)
            : Math.max(2, Math.min(100, pct));
        return (
          <div key={r.key} className="lo-viz-poll-row" role="listitem">
            <span className="lo-viz-poll-label">
              <span
                className="lo-party-dot"
                style={{ background: r.color ?? "var(--color-accent)" }}
              />
              {r.label}
            </span>
            <div className="lo-viz-poll-track" aria-hidden>
              <div
                className="lo-viz-poll-fill"
                style={{
                  width: `${widthPct}%`,
                  background: r.color ?? "var(--color-accent)",
                }}
              />
            </div>
            <span className="lo-tabular lo-viz-poll-pct">{pct.toFixed(1)}%</span>
          </div>
        );
      })}
    </div>
  );
}
