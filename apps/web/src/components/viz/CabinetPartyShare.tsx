type CabinetSlice = {
  short: string;
  name: string;
  color: string;
  count: number;
};

type Props = {
  filled: number;
  total: number;
  byParty: CabinetSlice[];
  independentCount?: number;
};

/**
 * Cabinet composition by party — answers which parties staff the executive.
 */
export function CabinetPartyShare({
  filled,
  total,
  byParty,
  independentCount = 0,
}: Props) {
  const denom = Math.max(filled, 1);
  const sorted = [...byParty].sort((a, b) => b.count - a.count);

  return (
    <figure className="lo-viz-cabinet" aria-label="Cabinet composition by party">
      <div className="lo-viz-seat-comp-track lo-viz-cabinet-track">
        {sorted.map((p) => (
          <span
            key={p.short}
            className="lo-viz-seat-comp-seg"
            style={{
              width: `${(p.count / denom) * 100}%`,
              background: p.color,
            }}
            title={`${p.name}: ${p.count} portfolio${p.count === 1 ? "" : "s"}`}
          />
        ))}
        {independentCount > 0 ? (
          <span
            className="lo-viz-seat-comp-seg lo-viz-seat-comp-vacant"
            style={{ width: `${(independentCount / denom) * 100}%` }}
            title={`No party / independent: ${independentCount}`}
          />
        ) : null}
      </div>
      <figcaption className="lo-viz-caption">
        {filled} of {total} portfolios filled
        {total - filled > 0 ? ` · ${total - filled} vacant` : ""}
      </figcaption>
      <ul className="lo-viz-legend">
        {sorted.map((p) => (
          <li key={p.short}>
            <span className="lo-party-dot" style={{ background: p.color }} />
            <span>
              {p.short} <strong className="lo-tabular">{p.count}</strong>
            </span>
          </li>
        ))}
        {independentCount > 0 ? (
          <li>
            <span className="lo-party-dot" style={{ background: "var(--color-border)" }} />
            <span>
              Unaffiliated <strong className="lo-tabular">{independentCount}</strong>
            </span>
          </li>
        ) : null}
      </ul>
    </figure>
  );
}
