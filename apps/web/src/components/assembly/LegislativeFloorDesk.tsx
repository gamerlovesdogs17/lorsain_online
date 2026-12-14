/**
 * Floor activity composition — AHD legislature proceedings + chamber presence.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */
import Link from "next/link";
import type { ReactNode } from "react";

export type FloorBillRow = {
  id: string;
  shortCode: string;
  title: string;
  stage: string;
  href: string;
};

export type LegislativeFloorDeskProps = {
  openVotes: number;
  bills: FloorBillRow[];
  governmentHint?: string | null;
  oppositionHint?: string | null;
  occupiedSeats?: number | null;
  totalSeats?: number | null;
  majorityThreshold?: number | null;
  /** Optional hemicycle or composition viz rendered beside proceedings. */
  chamberViz?: ReactNode;
};

export function LegislativeFloorDesk({
  openVotes,
  bills,
  governmentHint,
  oppositionHint,
  occupiedSeats = null,
  totalSeats = null,
  majorityThreshold = null,
  chamberViz,
}: LegislativeFloorDeskProps) {
  return (
    <section className="lo-floor-desk" aria-labelledby="floor-desk-h">
      <div className="lo-floor-desk-grid">
        <div className="lo-floor-desk-main">
          <header className="lo-floor-desk-head">
            <div>
              <p className="lo-eyebrow">Floor proceedings</p>
              <h2 id="floor-desk-h">Legislative desk</h2>
              <p className="lo-floor-desk-lead">
                Open votes: <strong>{openVotes}</strong>
                {governmentHint ? ` · Government priority: ${governmentHint}` : ""}
                {oppositionHint ? ` · Opposition: ${oppositionHint}` : ""}
              </p>
            </div>
            <div className="lo-agenda-actions">
              <Link href="/assembly/bills" className="lo-btn lo-btn-primary lo-btn-compact">
                Bills
              </Link>
              <Link href="/assembly/bills/new" className="lo-btn lo-btn-ghost lo-btn-compact">
                Draft
              </Link>
            </div>
          </header>

          {(occupiedSeats != null || majorityThreshold != null) && (
            <dl className="lo-floor-metrics">
              {occupiedSeats != null && totalSeats != null ? (
                <div>
                  <dt>Seated</dt>
                  <dd>
                    {occupiedSeats}/{totalSeats}
                  </dd>
                </div>
              ) : null}
              {majorityThreshold != null ? (
                <div>
                  <dt>Majority</dt>
                  <dd>{majorityThreshold}</dd>
                </div>
              ) : null}
              <div>
                <dt>Votes open</dt>
                <dd className={openVotes > 0 ? "lo-floor-metrics-urgent" : undefined}>
                  {openVotes}
                </dd>
              </div>
            </dl>
          )}

          <ul className="lo-floor-bill-list">
            {bills.length === 0 ? (
              <li className="lo-agenda-empty">No active measures on the floor list.</li>
            ) : (
              bills.map((b) => (
                <li key={b.id}>
                  <span className="lo-floor-bill-stage">{b.stage}</span>
                  <Link href={b.href} className="lo-floor-bill-title">
                    <span className="lo-floor-bill-code">{b.shortCode}</span>
                    {b.title}
                  </Link>
                </li>
              ))
            )}
          </ul>
        </div>

        {chamberViz ? <div className="lo-floor-desk-viz">{chamberViz}</div> : null}
      </div>
    </section>
  );
}
