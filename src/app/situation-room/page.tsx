import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/lib/mongodb";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { loadCrisisBoard, viewerFromCharacter } from "@/lib/crises/queries/crisisBoard";
import { SECTION_META, SECTION_ORDER } from "@/lib/crises/rules/crisisRow";
import { crisisImageUrl } from "@/lib/crises/crisisImages";
import { SeverityTag, CrisisThumb, CrisisEffectChip } from "@/components/crises/CrisisRowParts";
import { getCountryDisplayName } from "@/lib/country/countryDisplayNames";
import type { CountryId } from "@/lib/constants/countries";
import { SituationRoomActions } from "./SituationRoomActions";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Situation Room",
  description:
    "Active crises, public warnings, resolved crisis records and the responses open to your character.",
};

function placeLabel(
  crisis: { scope: string; countryIds: string[]; regionIds: string[] },
  regionNames: Record<string, string>
): string | null {
  if (crisis.scope === "global") return "Worldwide";
  if (crisis.scope === "country") {
    const names = crisis.countryIds.map((id) => getCountryDisplayName(id as CountryId));
    return names.length > 0 ? [...new Set(names)].join(", ") : null;
  }
  const names = crisis.regionIds.map((id) => regionNames[id] ?? id);
  return names.length > 0 ? [...new Set(names)].join(", ") : null;
}

function scopeLabel(scope: string): string {
  if (scope === "global") return "Global";
  if (scope === "country") return "National";
  return "Regional";
}

const EXPOSURE_LABEL: Record<string, string> = {
  country: "Affects your country",
  state: "Affects your region",
  sector: "Affects a company you run",
  holding: "Affects a company you hold",
  office: "You hold a responding office",
};

const CRISIS_STAGE_LABEL: Record<string, string> = {
  signal: "Early warning",
  onset: "Starting",
  peak: "Peak",
  aftermath: "Aftermath",
  resolved: "Resolved",
};

const CRISIS_TREND_LABEL: Record<string, string> = {
  rising: "getting worse",
  falling: "getting better",
  steady: "holding steady",
};

function turnsLeftLabel(turnsLeft: number | null): string | null {
  if (turnsLeft == null) return null;
  if (turnsLeft <= 0) return "Scheduled to end this turn";
  return `${turnsLeft} ${turnsLeft === 1 ? "turn" : "turns"} left`;
}

export default async function SituationRoomPage({
  searchParams,
}: {
  searchParams?: Promise<{ crisis?: string | string[] }>;
} = {}) {
  const params = searchParams ? await searchParams : {};
  const focusedCrisisId =
    typeof params.crisis === "string"
      ? params.crisis
      : Array.isArray(params.crisis)
        ? (params.crisis[0] ?? null)
        : null;
  const db = await getDb();
  const user = await getAuthUserWithCharacter().catch(() => null);
  const character = user?.hasCharacter && user.character ? user.character : null;
  const viewer = character ? await viewerFromCharacter(db, character) : null;
  const board = await loadCrisisBoard(db, viewer);

  const activeCount = board.crises.filter((row) => row.status === "active").length;
  const resolvedCount = board.crises.filter((row) => row.status === "resolved").length;
  const sections = SECTION_ORDER.map((section) => ({
    section,
    rows: board.crises.filter((row) => row.section === section),
  })).filter((group) => group.rows.length > 0);

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Republic of Terena · Crises and emergencies"
          title="Situation Room"
          lede="Active crises, public warnings and the responses open to your character. Decisions close on their published timers, and only the offices named on a crisis can answer it."
          emblem="government"
          tabs={[
            { href: "/situation-room", label: "Crisis board", exact: true },
            { href: "/actions", label: "Personal actions" },
            { href: "/chronicle", label: "The Chronicle" },
          ]}
          tabLabel="Situation Room sections"
          stats={[
            { label: "Active", value: activeCount },
            { label: "Resolved on record", value: resolvedCount },
            { label: "Your open responses", value: board.actionCount },
            { label: "Turn", value: board.currentTurn },
          ]}
        />

        <div className="space-y-8">
          <Suspense
            fallback={
              <div className="lr-card lr-card-pad text-body text-muted" role="status">
                Loading your available responses...
              </div>
            }
          >
            <SituationRoomActions hasCharacter={Boolean(character)} />
          </Suspense>

          {board.crises.length === 0 && (
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">No crises on record</h2>
              <p className="mt-2 text-body text-muted">
                No active crises or recent resolved crises are on the board. New developments appear
                here and on The Chronicle as the world advances.
              </p>
            </section>
          )}

          {sections.map(({ section, rows }) => {
            const meta = SECTION_META[section];
            const isHistory = section === "aftermath";
            return (
              <section key={section} aria-labelledby={`crisis-section-${section}`}>
                <div className="mb-3">
                  <h2 id={`crisis-section-${section}`} className="lr-section-title">
                    {meta.title}
                  </h2>
                  <p className="lr-meta mt-1">{meta.hint}</p>
                </div>

                {isHistory ? (
                  <div className="lr-table-wrap">
                    <table className="lr-table">
                      <thead>
                        <tr>
                          <th scope="col">Crisis</th>
                          <th scope="col">Where</th>
                          <th scope="col">Started</th>
                          <th scope="col">Peak severity</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((crisis) => (
                          <tr
                            key={crisis.id}
                            id={`crisis-${crisis.id}`}
                            data-focused={focusedCrisisId === crisis.id ? "true" : undefined}
                            className={`scroll-mt-24 ${
                              focusedCrisisId === crisis.id
                                ? "bg-[var(--lr-surface-muted)] outline outline-2 -outline-offset-2 outline-[var(--lr-accent)]"
                                : ""
                            }`}
                          >
                            <th scope="row">
                              <span className="block font-semibold">{crisis.name}</span>
                              {crisis.effects.length > 0 && (
                                <span className="mt-1 flex flex-wrap gap-1">
                                  {crisis.effects.slice(0, 3).map((effect, index) => (
                                    <CrisisEffectChip key={index} effect={effect} />
                                  ))}
                                </span>
                              )}
                            </th>
                            <td>
                              {placeLabel(crisis, board.regionNames) ?? scopeLabel(crisis.scope)}
                            </td>
                            <td className="whitespace-nowrap tabular-nums">
                              Turn {crisis.startTurn}
                            </td>
                            <td>
                              <SeverityTag band={crisis.severity} score={crisis.severityScore} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {rows.map((crisis) => {
                      const place = placeLabel(crisis, board.regionNames);
                      const remaining = turnsLeftLabel(crisis.turnsLeft);
                      const focused = focusedCrisisId === crisis.id;
                      return (
                        <article
                          key={crisis.id}
                          id={`crisis-${crisis.id}`}
                          data-focused={focused ? "true" : undefined}
                          className={`lr-card lr-card-pad scroll-mt-24 ${
                            focused
                              ? "outline outline-2 -outline-offset-2 outline-[var(--lr-accent)]"
                              : ""
                          }`}
                        >
                          <div className="flex flex-wrap items-start gap-3">
                            <CrisisThumb
                              src={crisisImageUrl(
                                {
                                  name: crisis.name,
                                  templateKey: crisis.templateKey ?? undefined,
                                  kind: crisis.kind,
                                },
                                320
                              )}
                              alt={`${crisis.name} illustration`}
                              className="hidden h-16 w-24 sm:block"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <SeverityTag band={crisis.severity} score={crisis.severityScore} />
                                <span className="lr-pill">{scopeLabel(crisis.scope)}</span>
                                {section === "warning" && (
                                  <span className="lr-pill">Early warning</span>
                                )}
                                {focused && (
                                  <span className="lr-pill lr-pill-gold">Linked crisis</span>
                                )}
                                {crisis.viewerCanAct && (
                                  <span className="lr-pill lr-pill-gold">You can respond</span>
                                )}
                              </div>
                              <h3 className="mt-2 text-lg font-semibold text-foreground">
                                {crisis.name}
                              </h3>
                              <p className="lr-meta">
                                {place ? `${place} · ` : ""}
                                Started turn {crisis.startTurn}
                                {remaining ? ` · ${remaining}` : ""}
                              </p>
                              <p className="mt-2 text-body text-foreground">{crisis.description}</p>

                              {crisis.effects.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {crisis.effects.slice(0, 6).map((effect, index) => (
                                    <CrisisEffectChip key={index} effect={effect} />
                                  ))}
                                  {crisis.effects.length > 6 && (
                                    <span className="lr-meta">
                                      +{crisis.effects.length - 6} more
                                    </span>
                                  )}
                                </div>
                              )}

                              {crisis.v2 && (
                                <p className="mt-2 text-body-sm text-muted">
                                  {CRISIS_STAGE_LABEL[crisis.v2.stage] ?? "Stage recorded"}.
                                  Severity {Math.round(crisis.v2.severity)} of 100,{" "}
                                  {CRISIS_TREND_LABEL[crisis.v2.trend] ?? "holding steady"}.
                                  {crisis.v2.turnsUntilExpiry != null &&
                                    ` Scheduled to end in ${crisis.v2.turnsUntilExpiry} ${
                                      crisis.v2.turnsUntilExpiry === 1 ? "turn" : "turns"
                                    }.`}
                                </p>
                              )}

                              {crisis.exposure.length > 0 && (
                                <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-body-sm text-muted">
                                  {crisis.exposure.map((reason) => (
                                    <span key={reason}>{EXPOSURE_LABEL[reason] ?? reason}</span>
                                  ))}
                                </p>
                              )}

                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                {crisis.viewerCanAct && (
                                  <Link
                                    href={`#respond-${crisis.id}`}
                                    className="lr-btn lr-btn-primary lr-btn-sm"
                                  >
                                    Open response
                                  </Link>
                                )}
                                {!crisis.viewerCanAct &&
                                  crisis.whoCanAct &&
                                  crisis.decisionOpen && (
                                    <span className="text-body-sm text-muted">
                                      Response open to: {crisis.whoCanAct}
                                    </span>
                                  )}
                                {crisis.responseClosed && (
                                  <span className="text-body-sm text-muted">Response closed</span>
                                )}
                                {crisis.v2?.levers && crisis.v2.levers.length > 0 && (
                                  <span className="text-body-sm text-muted">
                                    {crisis.v2.levers.length}{" "}
                                    {crisis.v2.levers.length === 1 ? "lever" : "levers"} available
                                    to your office
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}

          {resolvedCount > 0 && (
            <p className="lr-meta">
              Resolved crises stay on the board for 48 turns. Earlier records are kept in the
              national archive.
            </p>
          )}

          <p className="lr-meta">
            Every response uses the authority of the office your character holds. A refusal does not
            change crisis effects or funds.
          </p>
        </div>
      </div>
    </div>
  );
}
