import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { readTerenaGovernorDisplayData } from "@/lib/countries/ter/governorRead";
import { isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { PROVINCES_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { GovernorActions } from "./GovernorActions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Provincial Governors"),
  description:
    "Terena's 21 elected provincial governorships: officeholders, terms, vacancies, contests and provincial responsibilities.",
};

export default async function GovernorsPage() {
  const db = await getDb();
  const user = await getAuthUserWithCharacter().catch(() => null);
  let data = null;
  try {
    data = await readTerenaGovernorDisplayData(db);
  } catch {
    data = null;
  }
  if (!data) {
    return (
      <div className="lr-page">
        <div className="lr-container py-10">
          <div className="lr-alert lr-alert-error">The governor records could not be read.</div>
        </div>
      </div>
    );
  }
  const openContests = data.provinces.filter(
    (row) =>
      row.election && (row.election.status === "upcoming" || row.election.status === "active")
  ).length;
  const seatedGovernors = data.provinces.filter((row) => row.governor && !row.vacancy).length;
  const vacancies = data.provinces.length - seatedGovernors;
  const contestOptions = data.provinces.flatMap((row) =>
    row.election && (row.election.filingOpen || row.election.votingOpen)
      ? [{ provinceId: row.provinceId, provinceName: row.name, election: row.election }]
      : []
  );
  const character = user?.character ?? null;
  const isTerenaCharacter = Boolean(character && isTerenaCountryId(character.countryId));
  const provinces = [...data.provinces].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Politics · Provincial institutions"
          title="Provincial Governors"
          lede="Each of Terena's 21 provinces elects a Governor. Governors direct provincial administration, prepare provincial priorities within lawful resources and cooperate with the Provincial Assembly."
          emblem="provinces"
          tabs={PROVINCES_NAV}
          tabLabel="Provincial institutions"
          stats={[
            { label: "Turn", value: data.turn },
            { label: "Date", value: data.date },
            { label: "Provinces", value: data.provinces.length },
            { label: "Serving governors", value: seatedGovernors },
            { label: "Vacant offices", value: vacancies },
            { label: "Open contests", value: openContests },
          ]}
        />

        {contestOptions.length > 0 ? (
          <GovernorActions
            signedIn={Boolean(isTerenaCharacter)}
            homeProvinceId={isTerenaCharacter ? (character?.homeState ?? null) : null}
            contests={contestOptions}
          />
        ) : null}

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="governors-table-heading">
          <div className="lr-row">
            <div>
              <h2 id="governors-table-heading" className="lr-section-title">
                Governors by province
              </h2>
              <p className="lr-meta mt-1">
                Officeholders, terms, vacancies and scheduled elections for all{" "}
                {data.provinces.length} provinces.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/provinces" className="lr-btn lr-btn-sm">
                Provincial assemblies
              </Link>
              <Link href="/elections" className="lr-btn lr-btn-sm">
                Elections
              </Link>
            </div>
          </div>

          <div className="lr-table-wrap mt-4">
            <table className="lr-table">
              <thead>
                <tr>
                  <th scope="col">Province</th>
                  <th scope="col">Governor</th>
                  <th scope="col">Term ends</th>
                  <th scope="col" className="text-right">
                    Population
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">Election</th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {provinces.map((province) => (
                  <tr key={province.provinceId}>
                    <th scope="row">
                      <Link
                        href={`/provinces/${province.provinceId}`}
                        className="flex items-center gap-2 font-medium hover:text-[var(--lr-accent-ink)]"
                      >
                        <span className="lr-label w-8 shrink-0">{province.provinceId}</span>
                        {province.name}
                      </Link>
                    </th>
                    <td>
                      {province.governor ? (
                        <>
                          <span className="block">
                            {province.governor.holder.href ? (
                              <Link
                                href={province.governor.holder.href}
                                className="lr-link font-medium"
                              >
                                {province.governor.holder.name}
                              </Link>
                            ) : (
                              province.governor.holder.name
                            )}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--lr-muted)]">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: province.governor.holder.partyColor }}
                            />
                            {province.governor.holder.partyName}
                          </span>
                        </>
                      ) : (
                        <span className="text-[var(--lr-muted)]">Office vacant</span>
                      )}
                    </td>
                    <td className="tabular-nums">
                      {province.governor ? province.governor.termEnd : "Not applicable"}
                    </td>
                    <td className="text-right tabular-nums">
                      {formatLorsainNumber(province.population)}
                    </td>
                    <td>
                      {province.vacancy ? (
                        <>
                          <span className="lr-status">Vacant</span>
                          <span className="mt-1 block max-w-44 text-xs text-[var(--lr-muted)]">
                            Since {province.vacancy.vacancyDate}
                            {province.vacancy.specialRequired
                              ? `. By-election due by ${province.vacancy.specialPollDeadline}.`
                              : ". Filled at the regular poll."}
                          </span>
                        </>
                      ) : (
                        <span className="lr-status lr-status-accent">Serving</span>
                      )}
                    </td>
                    <td>
                      {province.election ? (
                        <>
                          <span className="block">
                            {province.election.status === "completed"
                              ? `Certified${province.election.winner ? `: ${province.election.winner.name}` : ""}`
                              : `Poll ${province.election.pollDate}`}
                          </span>
                          <span className="mt-0.5 block text-xs text-[var(--lr-muted)]">
                            {province.election.reason === "vacancy"
                              ? "By-election"
                              : "Regular election"}{" "}
                            · {province.election.status}
                            {province.election.filingOpen
                              ? ` · filing open to turn ${province.election.primaryEndTurn}`
                              : ""}
                          </span>
                          {province.election.status !== "completed" &&
                          province.election.candidates.length > 0 ? (
                            <span className="mt-0.5 block max-w-52 text-xs text-[var(--lr-muted)]">
                              Candidates:{" "}
                              {province.election.candidates
                                .filter((row) => row.status === "active")
                                .map((row) => row.name)
                                .join(", ")}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-xs text-[var(--lr-muted)]">Not yet scheduled</span>
                      )}
                    </td>
                    <td className="text-right">
                      <Link
                        href={`/provinces/${province.provinceId}`}
                        className="lr-link text-xs font-semibold"
                      >
                        Assembly
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="governor-powers-heading">
          <h2 id="governor-powers-heading" className="lr-section-title">
            Provincial responsibilities
          </h2>
          <div className="lr-grid lr-grid-2 mt-4">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {data.responsibilities.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div>
              <p className="text-sm leading-relaxed text-[var(--lr-muted)]">
                Governors act under the Constitution and national law. They do not hold national
                sovereign powers.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/constitution" className="lr-btn lr-btn-sm">
                  Constitution
                </Link>
                <Link href="/provinces" className="lr-btn lr-btn-sm">
                  Provincial assemblies
                </Link>
                <Link href="/politics" className="lr-btn lr-btn-sm">
                  Politics overview
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
