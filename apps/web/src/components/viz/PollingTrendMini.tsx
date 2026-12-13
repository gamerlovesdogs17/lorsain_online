type PollPoint = {
  id: string;
  label: string;
  results: Record<string, number>;
};

type PartyMeta = {
  short: string;
  color: string;
};

type Props = {
  polls: PollPoint[];
  parties: PartyMeta[];
  /** Max parties to plot (top by latest average). */
  maxSeries?: number;
};

/**
 * Compact multi-series spark chart of recent published polls.
 * Answers: are published shares drifting between fieldwork cycles?
 */
export function PollingTrendMini({ polls, parties, maxSeries = 5 }: Props) {
  if (polls.length < 2) {
    return (
      <p className="lo-muted" style={{ margin: 0 }}>
        Trend lines appear after at least two published polls.
      </p>
    );
  }

  const chronological = [...polls].reverse();
  const latest = chronological[chronological.length - 1];
  const ranked = parties
    .map((p) => ({ ...p, share: latest.results[p.short] ?? 0 }))
    .sort((a, b) => b.share - a.share)
    .slice(0, maxSeries);

  const w = 320;
  const h = 120;
  const pad = 12;
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;
  const n = chronological.length;
  const maxShare = Math.max(
    0.05,
    ...ranked.flatMap((p) => chronological.map((poll) => poll.results[p.short] ?? 0)),
  );

  function xAt(i: number) {
    return pad + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  }
  function yAt(share: number) {
    return pad + innerH - (share / maxShare) * innerH;
  }

  return (
    <figure className="lo-viz-trend">
      <svg viewBox={`0 0 ${w} ${h}`} className="lo-viz-trend-svg" role="img" aria-label="Polling trend">
        <line
          x1={pad}
          x2={w - pad}
          y1={yAt(0)}
          y2={yAt(0)}
          stroke="var(--color-border)"
          strokeWidth={1}
        />
        {ranked.map((p) => {
          const pts = chronological
            .map((poll, i) => `${xAt(i)},${yAt(poll.results[p.short] ?? 0)}`)
            .join(" ");
          return (
            <polyline
              key={p.short}
              fill="none"
              stroke={p.color}
              strokeWidth={2}
              points={pts}
            >
              <title>{p.short}</title>
            </polyline>
          );
        })}
      </svg>
      <ul className="lo-viz-legend">
        {ranked.map((p) => (
          <li key={p.short}>
            <span className="lo-party-dot" style={{ background: p.color }} />
            {p.short}
          </li>
        ))}
      </ul>
      <figcaption className="lo-viz-caption">
        Oldest → newest among {chronological.length} recent published polls (scale to series max).
      </figcaption>
    </figure>
  );
}
