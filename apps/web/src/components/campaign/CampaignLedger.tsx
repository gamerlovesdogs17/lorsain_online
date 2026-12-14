/**
 * Campaign financial / activity ledger from authoritative campaign_action_log.
 */
export type LedgerRow = {
  id: string;
  actionType: string;
  cost: number;
  createdAt: string | Date;
  spentFunds?: number;
  fundsAfter?: number;
  volunteersAfter?: number;
  ledgerKind?: string;
};

const ACTION_LABELS: Record<string, string> = {
  fundraise: "Fundraising",
  advertise: "Advertising",
  canvass: "Canvassing",
  rally: "Rally",
  issue_position: "Issue advocacy",
  endorse_peer: "Endorsement activity",
  regional_tour: "Regional tour",
};

export function CampaignLedger({
  rows,
  totalRaised,
  totalSpent,
}: {
  rows: LedgerRow[];
  totalRaised: number;
  totalSpent: number;
}) {
  return (
    <section className="lo-campaign-ledger" aria-labelledby="camp-ledger-h">
      <header className="lo-campaign-ledger-head">
        <div>
          <p className="lo-eyebrow">Campaign ledger</p>
          <h2 id="camp-ledger-h">Funds &amp; activity</h2>
        </div>
        <dl className="lo-campaign-ledger-totals">
          <div>
            <dt>Raised</dt>
            <dd>{totalRaised.toFixed(1)}</dd>
          </div>
          <div>
            <dt>Spent</dt>
            <dd>{totalSpent.toFixed(1)}</dd>
          </div>
        </dl>
      </header>
      {rows.length === 0 ? (
        <p className="lo-muted" style={{ fontSize: "0.9rem" }}>
          No campaign transactions yet.
        </p>
      ) : (
        <ul className="lo-campaign-ledger-list">
          {rows.map((r) => (
            <li key={r.id}>
              <span className="lo-campaign-ledger-when">
                {typeof r.createdAt === "string"
                  ? r.createdAt.slice(0, 16).replace("T", " ")
                  : r.createdAt.toISOString().slice(0, 16).replace("T", " ")}
              </span>
              <span className="lo-campaign-ledger-what">
                {ACTION_LABELS[r.actionType] ?? r.actionType}
                <span className="lo-muted"> · {r.cost} AP</span>
              </span>
              <span className="lo-campaign-ledger-amt">
                {r.spentFunds && r.spentFunds > 0
                  ? `−${r.spentFunds.toFixed(1)} funds`
                  : r.ledgerKind === "raise"
                    ? "Funds ↑"
                    : "—"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
