/**
 * Competing government / opposition agenda presentation.
 * Adapted from AHD cabinet / parliamentary priority surfaces.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

export type AgendaDeskItem = {
  domain: string;
  direction: string;
  priority: number;
};

export type GovernmentOppositionDeskProps = {
  governmentLabel: string;
  oppositionLabel: string;
  governmentItems: AgendaDeskItem[];
  oppositionItems: AgendaDeskItem[];
  /** Fixture / live label */
  sourceNote?: string;
};

function formatItem(it: AgendaDeskItem): string {
  const dir = it.direction === "raise" ? "Raise" : it.direction === "lower" ? "Lower" : "Hold";
  return `${dir} ${it.domain.replace(/_/g, " ")}`;
}

export function GovernmentOppositionDesk({
  governmentLabel,
  oppositionLabel,
  governmentItems,
  oppositionItems,
  sourceNote,
}: GovernmentOppositionDeskProps) {
  return (
    <section className="lo-card" style={{ marginBottom: 16 }}>
      <p className="lo-eyebrow">Political programme</p>
      <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-serif)", fontSize: "1.15rem" }}>
        Government and opposition
      </h2>
      {sourceNote ? (
        <p className="lo-muted" style={{ marginTop: 0, fontSize: "0.82rem" }}>
          {sourceNote}
        </p>
      ) : null}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 16,
        }}
      >
        <div>
          <strong>{governmentLabel}</strong>
          <ul className="lo-muted" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {governmentItems.length ? (
              governmentItems.slice(0, 6).map((it) => (
                <li key={`g-${it.domain}-${it.direction}`}>{formatItem(it)}</li>
              ))
            ) : (
              <li>No published governing priorities yet.</li>
            )}
          </ul>
        </div>
        <div>
          <strong>{oppositionLabel}</strong>
          <ul className="lo-muted" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {oppositionItems.length ? (
              oppositionItems.slice(0, 6).map((it) => (
                <li key={`o-${it.domain}-${it.direction}`}>{formatItem(it)}</li>
              ))
            ) : (
              <li>No opposition counter-agenda published.</li>
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
