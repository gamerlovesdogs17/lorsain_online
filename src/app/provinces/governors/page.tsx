import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { readTerenaGovernorDisplayData } from "@/lib/countries/ter/governorRead";
import { isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { PROVINCES_NAV, SectionNav } from "@/components/lorsain/SectionNav";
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
  const contestOptions = data.provinces.flatMap((row) =>
    row.election && (row.election.filingOpen || row.election.votingOpen)
      ? [{ provinceId: row.provinceId, provinceName: row.name, election: row.election }]
      : []
  );
  const character = user?.character ?? null;
  const isTerenaCharacter = Boolean(character && isTerenaCountryId(character.countryId));

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={PROVINCES_NAV} label="Provincial institutions" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Politics · Provincial institutions</p>
              <h1 className="lr-title mt-1">Provincial Governors</h1>
              <p className="lr-lede mt-2">
                Each of Terena&apos;s 21 provinces elects a Governor. Governors direct provincial
                administration, prepare provincial priorities within lawful resources and cooperate
                with the Provincial Assembly.
              </p>
              <p className="mt-2 text-xs text-[var(--lr-muted)]">
                Turn {data.turn} · {data.date} · {data.provinces.length} provinces · {openContests}{" "}
                open contests
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/provinces" className="lr-btn lr-btn-sm">
                Provincial Assemblies
              </Link>
              <Link href="/constitution" className="lr-btn lr-btn-sm">
                Constitution
              </Link>
            </div>
          </div>
        </header>

        <GovernorActions
          signedIn={Boolean(isTerenaCharacter)}
          homeProvinceId={isTerenaCharacter ? (character?.homeState ?? null) : null}
          contests={contestOptions}
        />

        <section className="lr-card lr-card-pad mt-6">
          <h2 className="lr-section-title">Provincial responsibilities</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {data.responsibilities.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--lr-muted)]">
            Governors act under the Constitution and national law. They do not hold national
            sovereign powers.
          </p>
        </section>

        <div className="lr-grid lr-grid-2 mt-6">
          {data.provinces.map((province) => (
            <article key={province.provinceId} className="lr-card lr-card-pad flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="lr-card-title text-lg">
                    <Link href={`/provinces/${province.provinceId}`} className="hover:underline">
                      {province.name}
                    </Link>
                  </h2>
                  <p className="mt-1 text-xs text-[var(--lr-muted)]">
                    {province.provinceId} · Population {formatLorsainNumber(province.population)}
                  </p>
                </div>
                {province.vacancy ? (
                  <span className="lr-status shrink-0">Vacant</span>
                ) : (
                  <span className="lr-status lr-status-accent shrink-0">Serving</span>
                )}
              </div>

              <dl className="mt-4 border-t border-[var(--lr-divider)] pt-3 text-sm">
                <div className="lr-kv">
                  <dt>Governor</dt>
                  <dd className="max-w-[64%] text-right">
                    {province.governor ? (
                      <>
                        {province.governor.holder.href ? (
                          <Link href={province.governor.holder.href} className="hover:underline">
                            {province.governor.holder.name}
                          </Link>
                        ) : (
                          province.governor.holder.name
                        )}{" "}
                        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--lr-muted)]">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full"
                            style={{ background: province.governor.holder.partyColor }}
                          />
                          {province.governor.holder.partyName}
                        </span>
                      </>
                    ) : (
                      <span className="text-[var(--lr-muted)]">Office vacant</span>
                    )}
                  </dd>
                </div>
                {province.governor ? (
                  <div className="lr-kv">
                    <dt>Term ends</dt>
                    <dd className="text-right">{province.governor.termEnd}</dd>
                  </div>
                ) : null}
                {province.vacancy ? (
                  <div className="lr-kv">
                    <dt>Vacancy</dt>
                    <dd className="max-w-[64%] text-right">
                      {province.vacancy.vacancyDate}
                      {province.vacancy.specialRequired
                        ? ` · by-election due by ${province.vacancy.specialPollDeadline}`
                        : " · filled at the regular poll"}
                    </dd>
                  </div>
                ) : null}
                {province.election ? (
                  <>
                    <div className="lr-kv">
                      <dt>{province.election.reason === "vacancy" ? "By-election" : "Election"}</dt>
                      <dd className="max-w-[64%] text-right">
                        {province.election.status === "completed"
                          ? `Certified${province.election.winner ? `: ${province.election.winner.name}` : ""}`
                          : `Poll ${province.election.pollDate} · ${province.election.status}`}
                        {province.election.filingOpen
                          ? ` · filing open to turn ${province.election.primaryEndTurn}`
                          : ""}
                      </dd>
                    </div>
                    {province.election.status !== "completed" &&
                    province.election.candidates.length > 0 ? (
                      <div className="lr-kv">
                        <dt>Candidates</dt>
                        <dd className="max-w-[64%] text-right">
                          {province.election.candidates
                            .filter((row) => row.status === "active")
                            .map((row) => row.name)
                            .join(", ")}
                        </dd>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="lr-kv">
                    <dt>Election</dt>
                    <dd className="text-right text-[var(--lr-muted)]">Not yet scheduled</dd>
                  </div>
                )}
              </dl>

              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/provinces/${province.provinceId}`}
                  className="lr-btn lr-btn-primary lr-btn-sm"
                >
                  Provincial Assembly
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
