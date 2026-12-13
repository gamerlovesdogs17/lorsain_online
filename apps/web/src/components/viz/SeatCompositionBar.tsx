type PartyShare = {
  id: string;
  short: string;
  name: string;
  color: string;
  seats: number;
};

type Props = {
  parties: PartyShare[];
  totalSeats: number;
  majorityThreshold: number;
  vacantSeats?: number;
  caption?: string;
};

/**
 * Stacked chamber composition bar answering: who holds how much of the Assembly,
 * and is anyone at or past a majority?
 */
export function SeatCompositionBar({
  parties,
  totalSeats,
  majorityThreshold,
  vacantSeats = 0,
  caption,
}: Props) {
  const occupied = parties.reduce((s, p) => s + p.seats, 0);
  const denom = Math.max(totalSeats, occupied + vacantSeats, 1);
  const majorityPct = (majorityThreshold / denom) * 100;

  return (
    <figure className="lo-viz-seat-comp" aria-label="Assembly seat composition">
      <div className="lo-viz-seat-comp-track" role="img" aria-label={`${occupied} of ${totalSeats} seats occupied`}>
        {parties
          .filter((p) => p.seats > 0)
          .map((p) => (
            <span
              key={p.id}
              className="lo-viz-seat-comp-seg"
              style={{
                width: `${(p.seats / denom) * 100}%`,
                background: p.color,
              }}
              title={`${p.name}: ${p.seats} seats`}
            />
          ))}
        {vacantSeats > 0 ? (
          <span
            className="lo-viz-seat-comp-seg lo-viz-seat-comp-vacant"
            style={{ width: `${(vacantSeats / denom) * 100}%` }}
            title={`Vacant: ${vacantSeats}`}
          />
        ) : null}
        <span
          className="lo-viz-majority-mark"
          style={{ left: `${majorityPct}%` }}
          title={`Majority at ${majorityThreshold}`}
        />
      </div>
      <figcaption className="lo-viz-caption">
        {caption ??
          `${occupied}/${totalSeats} seated · majority ${majorityThreshold}${
            vacantSeats > 0 ? ` · ${vacantSeats} vacant` : ""
          }`}
      </figcaption>
      <ul className="lo-viz-legend">
        {parties.map((p) => (
          <li key={p.id}>
            <span className="lo-party-dot" style={{ background: p.color }} />
            <span>
              {p.short} <strong className="lo-tabular">{p.seats}</strong>
              {p.seats >= majorityThreshold ? (
                <span className="lo-muted"> · majority</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
