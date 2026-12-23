import Link from "next/link";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { trustEntries, type OpinionView } from "./types";

export function OpinionPanel({ opinion }: { opinion: OpinionView | null }) {
  if (!opinion) {
    return (
      <div className="lr-card lr-card-pad">
        <h2 className="lr-section-title">No public opinion snapshot has been recorded yet</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
          The first national, regional and group snapshot is stored at the end of a processed turn.
          Approval, institutional trust and issue salience then update gradually from observed
          conditions.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Public opinion" className="space-y-5">
      <div className="lr-card lr-card-pad">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="lr-section-title">National sentiment, turn {opinion.turn}</h2>
            <p className="lr-meta mt-1">
              Uncertainty {formatLorsainNumber(opinion.uncertainty, 1)} · Confidence in the reading{" "}
              {formatLorsainNumber(opinion.national.confidence, 1)} / 100
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="lr-status">{opinion.mediaCoverage.reports} reports</span>
            <span className="lr-status">{opinion.mediaCoverage.editorials} editorials</span>
            <span className="lr-status">
              {opinion.civilSocietyActivity.advocacy} advocacy records
            </span>
            <span className="lr-status">
              {opinion.civilSocietyActivity.activeEvents} civic events
            </span>
          </div>
        </div>

        <div className="mt-5 grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="rounded border border-[var(--lr-divider)] p-4">
            <p className="lr-label">Government approval signal</p>
            <p className="mt-1 text-[2.3rem] font-bold leading-none tabular-nums">
              {formatLorsainNumber(opinion.national.governmentApproval, 1)}
            </p>
            <p className="mt-2 text-xs text-[var(--lr-muted)]">
              Change from previous snapshot: {opinion.prevDelta.governmentApproval >= 0 ? "+" : ""}
              {formatLorsainNumber(opinion.prevDelta.governmentApproval, 2)}
            </p>
            <p className="mt-1 text-xs text-[var(--lr-muted)]">
              This signal feeds the native government approval snapshot with capped modifiers. It
              does not replace approval.
            </p>
          </div>
          <div>
            <p className="lr-label">Institutional trust</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {trustEntries(opinion.national.institutionalTrust).map((row) => (
                <div key={row.key}>
                  <div className="flex items-center justify-between text-xs">
                    <span>{row.label}</span>
                    <span className="tabular-nums">{formatLorsainNumber(row.value, 1)}</span>
                  </div>
                  <div className="lr-bar-track mt-1">
                    <div
                      className="lr-bar-fill"
                      style={{ width: `${Math.max(2, Math.min(100, row.value))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {opinion.drivers.length > 0 ? (
          <div className="mt-5 border-t border-[var(--lr-divider)] pt-4">
            <p className="lr-label">What moved sentiment this turn</p>
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              {opinion.drivers.map((driver) => (
                <div key={driver.id} className="text-sm">
                  <p className="font-medium">
                    {driver.label}{" "}
                    <span className="tabular-nums text-[var(--lr-muted)]">
                      ({driver.effect >= 0 ? "+" : ""}
                      {formatLorsainNumber(driver.effect, 2)})
                    </span>
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--lr-muted)]">{driver.detail}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="lr-card lr-card-pad">
        <h2 className="lr-section-title">Regional sentiment</h2>
        <p className="lr-meta mt-1">
          Regional macro conditions, local civic activity and media reach. Values are bounded steps,
          not sudden jumps.
        </p>
        <div className="lr-table-wrap mt-3">
          <table className="lr-table">
            <thead>
              <tr>
                <th>Region</th>
                <th>Approval</th>
                <th>Courts</th>
                <th>Assembly</th>
                <th>Confidence</th>
                <th>Leading issues</th>
              </tr>
            </thead>
            <tbody>
              {opinion.regions.map((region) => (
                <tr key={region.regionId}>
                  <td className="font-medium">{region.regionName}</td>
                  <td className="tabular-nums">
                    {formatLorsainNumber(region.governmentApproval, 1)}
                  </td>
                  <td className="tabular-nums">
                    {formatLorsainNumber(region.institutionalTrust.courts, 1)}
                  </td>
                  <td className="tabular-nums">
                    {formatLorsainNumber(region.institutionalTrust.assembly, 1)}
                  </td>
                  <td className="tabular-nums">{formatLorsainNumber(region.confidence, 1)}</td>
                  <td>
                    {region.topIssues.map((issue) => issue.name).join(", ") || "No clear issue"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="lr-card lr-card-pad">
        <h2 className="lr-section-title">Population groups</h2>
        <p className="lr-meta mt-1">
          Groups weigh household or business conditions and their own priorities differently.
        </p>
        <div className="lr-grid lr-grid-2 mt-3">
          {opinion.groups.map((group) => (
            <article key={group.groupId} className="border-t border-[var(--lr-divider)] pt-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">{group.name}</h3>
                  <p className="text-xs text-[var(--lr-muted)]">
                    Weight {formatLorsainNumber(group.weight * 100, 1)}% of the public
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold tabular-nums">
                    {formatLorsainNumber(group.governmentApproval, 1)}
                  </p>
                  <p className="text-xs text-[var(--lr-muted)]">Approval</p>
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                Top priorities: {group.topIssues.join(", ")}. Trust in unions{" "}
                {formatLorsainNumber(group.institutionalTrust.unions, 1)}, courts{" "}
                {formatLorsainNumber(group.institutionalTrust.courts, 1)}, media{" "}
                {formatLorsainNumber(group.institutionalTrust.media, 1)}.
              </p>
            </article>
          ))}
        </div>
      </div>

      <p className="text-sm text-[var(--lr-muted)]">
        <Link href="/civil-society/media" className="lr-link">
          Read the media desks reporting these conditions
        </Link>{" "}
        or{" "}
        <Link href="/civil-society/events" className="lr-link">
          see civic events in progress
        </Link>
        .
      </p>
    </section>
  );
}
