import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/mongodb";
import { sitePageTitle } from "@/lib/siteBrand";
import { readTerenaHistory, type HistoryParty } from "@/lib/countries/ter/historyRead";
import { WORLD_NAV, SectionNav } from "@/components/lorsain/SectionNav";
import { formatLorsainMillions, formatLorsainPercent } from "@/lib/currency/lorsainCurrency";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("History and archive"),
  description:
    "The historical record of the Republic of Terena: election results, presidents, Assembly terms, constitutional amendments, court rulings, civil society milestones and long-run population and economic records.",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatCivilDate(value: string | null | undefined): string {
  if (!value) return "Date not recorded";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return value;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

function formatPopulation(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "No data";
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(value);
}

function PartyTag({ party }: { party: HistoryParty }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        aria-hidden="true"
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ background: party.color }}
      />
      <span>{party.name}</span>
    </span>
  );
}

function CompositionBar({ seats }: { seats: Array<{ party: HistoryParty; seats: number }> }) {
  const total = seats.reduce((sum, row) => sum + row.seats, 0);
  if (total <= 0) return null;
  return (
    <div
      className="flex h-3 w-full overflow-hidden rounded-full border border-[var(--lr-card-border)] bg-[var(--lr-surface-muted)]"
      role="img"
      aria-label={seats.map((row) => `${row.party.name} ${row.seats}`).join(", ")}
    >
      {seats.map((row) => (
        <span
          key={row.party.id}
          title={`${row.party.name}: ${row.seats}`}
          style={{ width: `${(row.seats / total) * 100}%`, background: row.party.color }}
        />
      ))}
    </div>
  );
}

function SectionHeading({
  id,
  title,
  description,
  action,
}: {
  id: string;
  title: string;
  description?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-[var(--lr-divider)] pb-2">
      <div>
        <h2
          id={id}
          className="scroll-mt-24 text-xl font-bold tracking-tight text-[var(--lr-ink-soft)]"
        >
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-[var(--lr-muted)]">{description}</p> : null}
      </div>
      {action ? (
        <Link
          href={action.href}
          className="text-sm font-semibold text-[var(--lr-accent-ink)] hover:underline"
        >
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

function StatCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="lr-card p-4">
      <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--lr-muted)]">
        {label}
      </p>
      <p className="mt-1 text-lg font-bold leading-snug text-[var(--lr-ink-soft)]">{value}</p>
      {detail ? <p className="mt-1 text-xs text-[var(--lr-muted)]">{detail}</p> : null}
    </div>
  );
}

const ANCHORS = [
  { href: "#elections", label: "Elections" },
  { href: "#presidents", label: "Presidents" },
  { href: "#assembly", label: "Assembly" },
  { href: "#constitution", label: "Constitution" },
  { href: "#courts", label: "Court" },
  { href: "#civil-society", label: "Civil society" },
  { href: "#economy", label: "Economy and population" },
  { href: "#timeline", label: "Timeline" },
];

export default async function HistoryPage() {
  const db = await getDb();
  const history = await readTerenaHistory(db);
  const latestPresidents = [...history.administrations].reverse();
  const latestEconomy = [...history.economy.series].reverse();

  return (
    <div className="lr-page">
      <div className="lr-container pb-12 pt-6 md:pt-8">
        <header className="lr-masthead">
          <p className="lr-eyebrow">Republic of Terena</p>
          <h1 className="mt-1">History and archive</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--lr-muted)]">
            The record of Terena&apos;s institutions, elections, laws and people. Founding history
            sits beside the living record written by the simulation, so every change can be traced
            to the turn and decision that produced it.
          </p>
          <div className="lr-edition-line mt-2">
            <span>{formatCivilDate(history.civilDate)}</span>
            <span aria-hidden="true">·</span>
            <span>Turn {history.currentTurn}</span>
          </div>
        </header>

        <div className="mt-4">
          <SectionNav items={WORLD_NAV} label="World sections" />
        </div>

        <nav aria-label="Archive sections" className="mb-5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {ANCHORS.map((anchor) => (
            <a
              key={anchor.href}
              href={anchor.href}
              className="font-medium text-[var(--lr-accent-ink)] hover:underline"
            >
              {anchor.label}
            </a>
          ))}
        </nav>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="President"
            value={history.sittingPresident?.name ?? "Office vacant"}
            detail={
              history.sittingPresident
                ? `${history.sittingPresident.party.name}${history.sittingPresident.since ? `, since ${formatCivilDate(history.sittingPresident.since)}` : ""}`
                : "No sitting president recorded"
            }
          />
          <StatCard
            label="Next Assembly election"
            value={
              history.nextAssemblyElection?.pollDate
                ? formatCivilDate(history.nextAssemblyElection.pollDate)
                : "Not yet scheduled"
            }
            detail={
              history.nextAssemblyElection?.assumptionDate
                ? `New term begins ${formatCivilDate(history.nextAssemblyElection.assumptionDate)}`
                : undefined
            }
          />
          <StatCard
            label="Sitting Assembly"
            value={`${history.sittingAssembly.filledSeats} of ${history.sittingAssembly.totalSeats} seats filled`}
            detail={
              history.sittingAssembly.vacantSeats > 0
                ? `${history.sittingAssembly.vacantSeats} vacant`
                : "No vacancies"
            }
          />
          <StatCard
            label="Population"
            value={formatPopulation(history.economy.current?.population)}
            detail={
              history.economy.current?.gdpMillions != null
                ? `GDP ${formatLorsainMillions(history.economy.current.gdpMillions)}`
                : undefined
            }
          />
        </div>

        <section className="mt-8">
          <SectionHeading
            id="elections"
            title="Elections and results"
            description="Every resolved presidential, Assembly and by-election contest, with certified winners and seat totals."
            action={{ href: "/elections", label: "Current elections" }}
          />
          {history.elections.length === 0 ? (
            <p className="lr-empty">
              No elections have been resolved in this world yet. Upcoming and active contests are
              listed on the elections page.
            </p>
          ) : (
            <div className="lr-table-wrap overflow-x-auto">
              <table className="lr-table">
                <thead>
                  <tr>
                    <th scope="col">Polling date</th>
                    <th scope="col">Contest</th>
                    <th scope="col">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {history.elections.map((election) => (
                    <tr key={election.key}>
                      <td className="whitespace-nowrap align-top">
                        {formatCivilDate(election.pollDate)}
                      </td>
                      <td className="align-top">
                        <span className="font-semibold text-[var(--lr-ink-soft)]">
                          {election.typeLabel}
                        </span>
                        {election.constituency ? (
                          <span className="block text-xs text-[var(--lr-muted)]">
                            {election.constituency}
                          </span>
                        ) : null}
                        {election.candidateCount > 0 ? (
                          <span className="block text-xs text-[var(--lr-muted)]">
                            {election.candidateCount}{" "}
                            {election.candidateCount === 1 ? "candidate" : "candidates"}
                          </span>
                        ) : null}
                      </td>
                      <td className="align-top">
                        {election.type === "assembly" ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                              {election.seatTotals.map((row) => (
                                <span
                                  key={row.party.id}
                                  className="inline-flex items-center gap-1.5"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="inline-block h-2.5 w-2.5 rounded-full"
                                    style={{ background: row.party.color }}
                                  />
                                  <span>{row.party.name}</span>
                                  <span className="font-semibold">{row.seats}</span>
                                </span>
                              ))}
                            </div>
                            <CompositionBar seats={election.seatTotals} />
                            <p className="text-xs text-[var(--lr-muted)]">
                              {election.seatsFilled ?? 0} seats filled
                              {election.vacancies ? `, ${election.vacancies} vacant` : ""}
                            </p>
                          </div>
                        ) : election.winners.length > 0 ? (
                          <div className="space-y-1 text-sm">
                            {election.winners.map((winner, index) => (
                              <p key={`${election.key}-${index}`}>
                                <span className="font-semibold text-[var(--lr-ink-soft)]">
                                  {winner.name}
                                </span>
                                <span className="text-[var(--lr-muted)]">, </span>
                                <PartyTag party={winner.party} />
                              </p>
                            ))}
                          </div>
                        ) : (
                          <span className="text-sm text-[var(--lr-muted)]">Result certified</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mt-8">
          <SectionHeading
            id="presidents"
            title="Presidents and administrations"
            description="The founding presidential record followed by administrations elected during the simulation."
          />
          <div className="lr-table-wrap overflow-x-auto">
            <table className="lr-table">
              <thead>
                <tr>
                  <th scope="col">In office</th>
                  <th scope="col">President</th>
                  <th scope="col">Party</th>
                  <th scope="col">Elected</th>
                </tr>
              </thead>
              <tbody>
                {latestPresidents.map((row, index) => (
                  <tr key={`${row.name}-${row.termStart ?? index}`}>
                    <td className="whitespace-nowrap align-top">
                      {formatCivilDate(row.termStart)} to{" "}
                      {row.current ? "present" : formatCivilDate(row.termEnd)}
                    </td>
                    <td className="align-top">
                      <span className="font-semibold text-[var(--lr-ink-soft)]">{row.name}</span>
                      {row.current ? (
                        <span className="lr-status lr-status-accent ml-2 align-middle">
                          Incumbent
                        </span>
                      ) : null}
                      {row.source === "founding" ? (
                        <span className="block text-xs text-[var(--lr-muted)]">
                          Founding record
                        </span>
                      ) : null}
                    </td>
                    <td className="align-top">
                      <PartyTag party={row.party} />
                    </td>
                    <td className="whitespace-nowrap align-top">
                      {formatCivilDate(row.electedDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-8">
          <SectionHeading
            id="assembly"
            title="National Assembly terms"
            description="The sitting chamber and each certified Assembly term, from the founding election onwards."
            action={{ href: "/assembly", label: "Open the National Assembly" }}
          />
          <div className="lr-card lr-card-pad mb-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--lr-ink-soft)]">Sitting Assembly</h3>
              <p className="text-xs text-[var(--lr-muted)]">
                {history.sittingAssembly.filledSeats} of {history.sittingAssembly.totalSeats} seats
                filled
                {history.nextTermEnd
                  ? ` · Current term ends ${formatCivilDate(history.nextTermEnd)}`
                  : ""}
              </p>
            </div>
            <div className="mt-3">
              <CompositionBar seats={history.sittingAssembly.composition} />
            </div>
            {history.sittingAssembly.composition.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
                {history.sittingAssembly.composition.map((row) => (
                  <span key={row.party.id} className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ background: row.party.color }}
                    />
                    <span>{row.party.name}</span>
                    <span className="font-semibold">{row.seats}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-[var(--lr-muted)]">
                No sitting members are recorded.
              </p>
            )}
            {history.nextAssemblyElection ? (
              <p className="mt-3 border-t border-[var(--lr-divider)] pt-2 text-sm text-[var(--lr-muted)]">
                Next regular election: polling{" "}
                {formatCivilDate(history.nextAssemblyElection.pollDate)}
                {history.nextAssemblyElection.assumptionDate
                  ? `, with the new term beginning ${formatCivilDate(history.nextAssemblyElection.assumptionDate)}`
                  : ""}
                .
              </p>
            ) : null}
          </div>
          <div className="lr-table-wrap overflow-x-auto">
            <table className="lr-table">
              <thead>
                <tr>
                  <th scope="col">Election</th>
                  <th scope="col">Term</th>
                  <th scope="col">Seats</th>
                  <th scope="col">Composition</th>
                </tr>
              </thead>
              <tbody>
                {history.assemblyTerms
                  .slice()
                  .reverse()
                  .map((term, index) => (
                    <tr key={`${term.source}-${term.year ?? index}-${term.pollDate ?? ""}`}>
                      <td className="whitespace-nowrap align-top">
                        <span className="font-semibold text-[var(--lr-ink-soft)]">
                          {term.year ?? "Undated"} election
                        </span>
                        <span className="block text-xs text-[var(--lr-muted)]">
                          {term.source === "founding"
                            ? "Founding record"
                            : "Certified in simulation"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap align-top text-sm">
                        {term.assumptionDate
                          ? `${formatCivilDate(term.assumptionDate)}${term.termEnd ? ` to ${formatCivilDate(term.termEnd)}` : ""}`
                          : `Polling ${formatCivilDate(term.pollDate)}${term.termEnd ? `, term ends ${formatCivilDate(term.termEnd)}` : ""}`}
                      </td>
                      <td className="whitespace-nowrap align-top text-sm">
                        {term.seatsFilled} filled
                        {term.vacancies ? `, ${term.vacancies} vacant` : ""}
                      </td>
                      <td className="align-top">
                        <div className="flex min-w-[220px] flex-wrap gap-x-3 gap-y-1 text-xs">
                          {term.composition.map((row) => (
                            <span key={row.party.id} className="inline-flex items-center gap-1">
                              <span
                                aria-hidden="true"
                                className="inline-block h-2 w-2 rounded-full"
                                style={{ background: row.party.color }}
                              />
                              <span>{row.party.name}</span>
                              <span className="font-semibold">{row.seats}</span>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-8">
          <SectionHeading
            id="constitution"
            title="Constitution and amendments"
            description="Ratified amendments and proposals under consideration. The founding text remains in force unless amended through the constitutional process."
            action={{ href: "/constitution", label: "Read the Constitution" }}
          />
          <p className="mb-3 text-sm text-[var(--lr-muted)]">
            {history.constitution.lastAmendedDate
              ? `Most recent amendment ratified on ${formatCivilDate(history.constitution.lastAmendedDate)}.`
              : "The 1971 Constitution remains in its founding form."}
          </p>
          {history.constitution.ratified.length > 0 ? (
            <div className="space-y-2">
              {history.constitution.ratified.map((row, index) => (
                <article
                  key={`ratified-${index}`}
                  className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-semibold text-[var(--lr-ink-soft)]">{row.title}</h3>
                    <span className="lr-status lr-status-positive">{row.statusLabel}</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--lr-muted)]">
                    {[row.subject, row.alternative].filter(Boolean).join(": ")}
                    {row.date ? ` · Ratified ${formatCivilDate(row.date)}` : ""}
                  </p>
                  {row.detail ? <p className="mt-2 text-sm leading-relaxed">{row.detail}</p> : null}
                </article>
              ))}
            </div>
          ) : null}
          {history.constitution.proposals.length > 0 ? (
            <div className="mt-3 space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-[0.06em] text-[var(--lr-muted)]">
                Proposals and recent votes
              </h3>
              {history.constitution.proposals.map((row, index) => (
                <article
                  key={`proposal-${index}`}
                  className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-semibold text-[var(--lr-ink-soft)]">{row.title}</h4>
                    <span className="lr-status">{row.statusLabel}</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--lr-muted)]">
                    {[row.subject, row.alternative].filter(Boolean).join(": ")}
                    {row.date ? ` · ${formatCivilDate(row.date)}` : ""}
                  </p>
                  {row.detail ? (
                    <p className="mt-2 text-sm text-[var(--lr-muted)]">{row.detail}</p>
                  ) : null}
                </article>
              ))}
            </div>
          ) : history.constitution.ratified.length === 0 ? (
            <p className="lr-empty">
              No constitutional amendments have been proposed in this world.
            </p>
          ) : null}
        </section>

        <section className="mt-8">
          <SectionHeading
            id="courts"
            title="Constitutional Court"
            description={`${history.court.seatedJustices} Justices seated, ${history.court.vacancies} ${history.court.vacancies === 1 ? "vacancy" : "vacancies"}. Appointments and rulings are part of the permanent record.`}
            action={{ href: "/court", label: "Open the Court" }}
          />
          {history.court.decidedCases.length > 0 ? (
            <div className="mb-3">
              <h3 className="mb-2 text-sm font-bold uppercase tracking-[0.06em] text-[var(--lr-muted)]">
                Rulings
              </h3>
              <div className="space-y-2">
                {history.court.decidedCases.map((row, index) => (
                  <article
                    key={`case-${index}`}
                    className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="font-semibold text-[var(--lr-ink-soft)]">{row.title}</h4>
                      <span className="text-xs text-[var(--lr-muted)]">
                        {formatCivilDate(row.date)}
                      </span>
                    </div>
                    {row.detail ? (
                      <p className="mt-1 text-sm text-[var(--lr-muted)]">{row.detail}</p>
                    ) : null}
                  </article>
                ))}
              </div>
            </div>
          ) : null}
          {history.court.records.length > 0 ? (
            <div>
              <h3 className="mb-2 text-sm font-bold uppercase tracking-[0.06em] text-[var(--lr-muted)]">
                Court record
              </h3>
              <ul className="space-y-1.5 text-sm">
                {history.court.records.map((row, index) => (
                  <li key={`court-record-${index}`} className="flex flex-wrap gap-x-2">
                    <span className="whitespace-nowrap text-xs text-[var(--lr-muted)]">
                      {formatCivilDate(row.date)}
                    </span>
                    <span>{row.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : history.court.decidedCases.length === 0 ? (
            <p className="lr-empty">No judicial appointments or rulings have been recorded yet.</p>
          ) : null}
        </section>

        <section className="mt-8">
          <SectionHeading
            id="civil-society"
            title="Civil society"
            description={`${history.civilSociety.organizationCount} civil society organizations are recorded in Terena. Completed public events are listed below.`}
            action={{ href: "/civil-society/events", label: "Civic events" }}
          />
          {history.civilSociety.events.length === 0 ? (
            <p className="lr-empty">No completed civic events have been recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {history.civilSociety.events.map((event, index) => (
                <article
                  key={`civil-event-${index}`}
                  className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-semibold text-[var(--lr-ink-soft)]">{event.title}</h3>
                    <span className="text-xs text-[var(--lr-muted)]">
                      {formatCivilDate(event.date)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--lr-muted)]">
                    {event.organization} · {event.kindLabel} ·{" "}
                    {formatPopulation(event.participants)} participants
                  </p>
                  {event.outcome ? <p className="mt-2 text-sm">{event.outcome}</p> : null}
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="mt-8">
          <SectionHeading
            id="economy"
            title="Population and economy over time"
            description="Year-end population, output and government approval recorded by the native simulation."
            action={{ href: "/economy", label: "Economy overview" }}
          />
          {history.economy.series.length > 0 ? (
            <div className="lr-table-wrap overflow-x-auto">
              <table className="lr-table">
                <thead>
                  <tr>
                    <th scope="col">Year</th>
                    <th scope="col">Population</th>
                    <th scope="col">GDP</th>
                    <th scope="col">Government approval</th>
                  </tr>
                </thead>
                <tbody>
                  {latestEconomy.map((point, index) => (
                    <tr key={`${point.year ?? "year"}-${point.turn}-${index}`}>
                      <td className="whitespace-nowrap font-semibold text-[var(--lr-ink-soft)]">
                        {point.year ?? "Current"}
                      </td>
                      <td>{formatPopulation(point.population)}</td>
                      <td>{formatLorsainMillions(point.gdpMillions)}</td>
                      <td>
                        {point.approval != null ? formatLorsainPercent(point.approval) : "No data"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="lr-card lr-card-pad">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.06em] text-[var(--lr-muted)]">
                    Population
                  </p>
                  <p className="mt-1 text-lg font-bold">
                    {formatPopulation(history.economy.current?.population)}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-[0.06em] text-[var(--lr-muted)]">GDP</p>
                  <p className="mt-1 text-lg font-bold">
                    {formatLorsainMillions(history.economy.current?.gdpMillions)}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-[0.06em] text-[var(--lr-muted)]">
                    Government approval
                  </p>
                  <p className="mt-1 text-lg font-bold">
                    {history.economy.currentApproval != null
                      ? formatLorsainPercent(history.economy.currentApproval)
                      : "No data"}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-sm text-[var(--lr-muted)]">
                Long-run annual records appear here as the simulation records turns. Current values
                come from the live national accounts.
              </p>
            </div>
          )}
        </section>

        <section className="mt-8">
          <SectionHeading
            id="timeline"
            title="Terena through its history"
            description="The founding timeline that shaped the Republic, followed by events recorded during the simulation."
          />
          {history.worldEvents.length > 0 ? (
            <div className="mb-4">
              <h3 className="mb-2 text-sm font-bold uppercase tracking-[0.06em] text-[var(--lr-muted)]">
                Recorded in this world
              </h3>
              <ul className="space-y-1.5 text-sm">
                {history.worldEvents.map((event, index) => (
                  <li key={`world-event-${index}`} className="flex flex-wrap gap-x-2">
                    <span className="whitespace-nowrap text-xs text-[var(--lr-muted)]">
                      {formatCivilDate(event.date)}
                    </span>
                    <span>{event.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <ol className="space-y-1.5">
            {history.foundingTimeline.map((entry, index) => (
              <li key={`timeline-${entry.year ?? index}-${index}`} className="flex gap-3 text-sm">
                <span className="w-12 shrink-0 font-mono text-xs font-semibold text-[var(--lr-muted)]">
                  {entry.year ?? ""}
                </span>
                <span>{entry.title}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
