/**
 * Political desk header — adapted from AHD OfficeDashboardBody + Meter patterns.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */
import Link from "next/link";

export type PoliticalDeskProps = {
  name: string;
  roleHints: string[];
  actionsRemaining: number | null;
  actionsGranted: number | null;
  urgentCount: number;
  opportunityCount: number;
  /** Soft-capped composite standing (0–1) when known. */
  recognitionScore?: number | null;
  profileHref?: string | null;
  links?: Array<{ href: string; label: string }>;
};

export function PoliticalDesk({
  name,
  roleHints,
  actionsRemaining,
  actionsGranted,
  urgentCount,
  opportunityCount,
  recognitionScore = null,
  profileHref,
  links = [],
}: PoliticalDeskProps) {
  const actionPct =
    actionsRemaining != null && actionsGranted != null && actionsGranted > 0
      ? Math.max(0, Math.min(100, (actionsRemaining / actionsGranted) * 100))
      : null;
  const standingPct =
    recognitionScore != null
      ? Math.max(0, Math.min(100, recognitionScore * 100))
      : null;

  return (
    <section className="lo-card lo-political-desk" style={{ marginBottom: 12 }}>
      <div className="lo-campaign-desk-head">
        <div>
          <p className="lo-eyebrow">Political desk</p>
          <h2 style={{ margin: 0, fontFamily: "var(--font-serif)", fontSize: "1.25rem" }}>
            {name}
          </h2>
          <p className="lo-muted" style={{ margin: "6px 0 0" }}>
            {roleHints.join(" · ") || "Public life"}
          </p>
        </div>
        {profileHref ? (
          <Link href={profileHref} className="lo-btn lo-btn-ghost lo-btn-compact">
            Profile
          </Link>
        ) : null}
      </div>

      <dl className="lo-desk-stats">
        <div className="lo-desk-stat">
          <dt>Actions left</dt>
          <dd>
            {actionsRemaining != null
              ? `${actionsRemaining}${actionsGranted != null ? ` / ${actionsGranted}` : ""}`
              : "—"}
          </dd>
          {actionPct != null ? (
            <div className="lo-desk-meter" aria-hidden="true" style={{ marginTop: 8 }}>
              <span style={{ width: `${actionPct}%` }} />
            </div>
          ) : null}
        </div>
        <div className="lo-desk-stat">
          <dt>Standing</dt>
          <dd>{standingPct != null ? `${Math.round(standingPct)}%` : "—"}</dd>
          {standingPct != null ? (
            <div className="lo-desk-meter" aria-hidden="true" style={{ marginTop: 8 }}>
              <span style={{ width: `${standingPct}%` }} />
            </div>
          ) : null}
        </div>
        <div className="lo-desk-stat">
          <dt>Urgent</dt>
          <dd>{urgentCount}</dd>
        </div>
        <div className="lo-desk-stat">
          <dt>Opportunities</dt>
          <dd>{opportunityCount}</dd>
        </div>
      </dl>

      {links.length ? (
        <div className="lo-agenda-actions">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="lo-btn lo-btn-ghost lo-btn-compact">
              {l.label}
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}
