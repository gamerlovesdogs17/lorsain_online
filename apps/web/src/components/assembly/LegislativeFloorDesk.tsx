/**
 * Floor activity strip — AHD legislature / DueSoon-inspired proceedings desk.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */
import Link from "next/link";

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
};

export function LegislativeFloorDesk({
  openVotes,
  bills,
  governmentHint,
  oppositionHint,
}: LegislativeFloorDeskProps) {
  return (
    <section className="lo-card" style={{ marginBottom: 16 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 12,
          alignItems: "flex-start",
        }}
      >
        <div>
          <p className="lo-eyebrow">Floor proceedings</p>
          <h2 style={{ margin: 0, fontFamily: "var(--font-serif)", fontSize: "1.15rem" }}>
            Legislative desk
          </h2>
          <p className="lo-muted" style={{ margin: "6px 0 0" }}>
            Open votes: <strong>{openVotes}</strong>
            {governmentHint ? ` · Gov: ${governmentHint}` : ""}
            {oppositionHint ? ` · Opp: ${oppositionHint}` : ""}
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
      </div>
      <ul className="lo-agenda-list" style={{ marginTop: 12 }}>
        {bills.length === 0 ? (
          <li className="lo-agenda-empty">No active measures on the floor list.</li>
        ) : (
          bills.map((b) => (
            <li key={b.id} className="lo-agenda-item">
              <span className="lo-agenda-kind">{b.stage}</span>
              <Link href={b.href} className="lo-agenda-title">
                {b.shortCode} — {b.title}
              </Link>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
