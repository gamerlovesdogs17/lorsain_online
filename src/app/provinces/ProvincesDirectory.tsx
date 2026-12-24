import Link from "next/link";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import type { ProvincialDisplayData } from "@/lib/countries/ter/provincialAssemblyRead";
import { PROVINCES_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";

function WeightBar({
  composition,
  totalWeight,
}: {
  composition: ProvincialDisplayData["provinces"][number]["composition"];
  totalWeight: number;
}) {
  if (totalWeight <= 0) {
    return (
      <div
        className="h-1.5 w-full min-w-20 rounded-full bg-[var(--lr-surface-muted)]"
        aria-hidden="true"
      />
    );
  }
  return (
    <div
      className="flex h-1.5 w-full min-w-20 overflow-hidden rounded-full bg-[var(--lr-surface-muted)]"
      role="img"
      aria-label="Weighted party composition"
    >
      {composition.map((party) => (
        <span
          key={party.partyId}
          style={{
            width: `${(party.weight / totalWeight) * 100}%`,
            background: party.partyColor,
          }}
          title={`${party.partyName}: ${party.weight} weight`}
        />
      ))}
    </div>
  );
}

export function ProvincesDirectory({ data }: { data: ProvincialDisplayData }) {
  const totalSeats = data.provinces.reduce((sum, row) => sum + row.seats, 0);
  const totalWeight = data.provinces.reduce((sum, row) => sum + row.totalWeight, 0);
  const openMotions = data.provinces.reduce((sum, row) => sum + row.openMotions.length, 0);
  const playerProvince = data.playerDelegate
    ? data.provinces.find((row) => row.provinceId === data.playerDelegate!.provinceId)
    : null;
  const provinces = [...data.provinces].sort((a, b) => a.name.localeCompare(b.name));
  const largestWeight = provinces.reduce((max, row) => Math.max(max, row.totalWeight), 0);

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Politics · Provincial institutions"
          title="Provincial Assemblies"
          lede="Terena's provinces each seat one delegate per registered provincial party organization. Delegates vote with the weight of their organization's units, voice priorities and petitions, elect a presiding officer and ratify constitutional amendments."
          emblem="provinces"
          tabs={PROVINCES_NAV}
          tabLabel="Provincial institutions"
          stats={[
            { label: "Turn", value: data.turn },
            { label: "Date", value: data.date },
            { label: "Assemblies", value: data.provinces.length },
            { label: "Seated delegates", value: totalSeats },
            { label: "Voting weight", value: formatLorsainNumber(totalWeight) },
            { label: "Open motions", value: openMotions },
          ]}
        />

        {playerProvince ? (
          <div className="lr-alert mt-4 flex flex-wrap items-center justify-between gap-2">
            <span>
              You are a seated delegate for {playerProvince.name}. You may sponsor motions, vote and
              stand for presiding officer in that assembly.
            </span>
            <Link
              href={`/provinces/${playerProvince.provinceId}`}
              className="lr-btn lr-btn-primary lr-btn-sm"
            >
              Open {playerProvince.name}
            </Link>
          </div>
        ) : null}

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="provincial-table-heading">
          <div className="lr-row">
            <div>
              <h2 id="provincial-table-heading" className="lr-section-title">
                Provincial delegations
              </h2>
              <p className="lr-meta mt-1">
                One row per province. Voting weight is set by seated party organizations, not by
                population or Assembly seats.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/provinces/governors" className="lr-btn lr-btn-sm">
                Governors
              </Link>
              <Link href="/assembly" className="lr-btn lr-btn-sm">
                National Assembly
              </Link>
            </div>
          </div>

          <div className="lr-table-wrap mt-4">
            <table className="lr-table">
              <thead>
                <tr>
                  <th scope="col">Province</th>
                  <th scope="col" className="text-right">
                    Population
                  </th>
                  <th scope="col" className="text-right">
                    Delegates
                  </th>
                  <th scope="col">Voting weight</th>
                  <th scope="col">Largest party</th>
                  <th scope="col">Presiding officer</th>
                  <th scope="col">Priority</th>
                  <th scope="col" className="text-right">
                    Motions
                  </th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {provinces.map((province) => {
                  const largest = [...province.composition].sort((a, b) => b.weight - a.weight)[0];
                  const share =
                    largest && province.totalWeight > 0
                      ? Math.round((largest.weight / province.totalWeight) * 100)
                      : null;
                  return (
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
                      <td className="text-right tabular-nums">
                        {formatLorsainNumber(province.population)}
                      </td>
                      <td className="text-right tabular-nums">{province.seats}</td>
                      <td>
                        <div className="flex min-w-36 items-center gap-2">
                          <WeightBar
                            composition={province.composition}
                            totalWeight={province.totalWeight}
                          />
                          <span className="shrink-0 text-xs tabular-nums text-[var(--lr-muted)]">
                            {formatLorsainNumber(province.totalWeight)}
                          </span>
                        </div>
                      </td>
                      <td>
                        {largest ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: largest.partyColor }}
                            />
                            <span>{largest.partyName}</span>
                            {share !== null ? (
                              <span className="text-xs text-[var(--lr-muted)]">{share}%</span>
                            ) : null}
                          </span>
                        ) : (
                          <span className="text-[var(--lr-muted)]">No seated delegate</span>
                        )}
                      </td>
                      <td>
                        {province.presidingOfficer ? (
                          <>
                            <span className="block">{province.presidingOfficer.name}</span>
                            <span className="block text-xs text-[var(--lr-muted)]">
                              {province.presidingOfficer.partyName}
                            </span>
                          </>
                        ) : (
                          <span className="text-[var(--lr-muted)]">Not elected</span>
                        )}
                      </td>
                      <td>
                        {province.priority ? (
                          <span className="line-clamp-2 max-w-56">{province.priority.subject}</span>
                        ) : (
                          <span className="text-[var(--lr-muted)]">None adopted</span>
                        )}
                      </td>
                      <td className="text-right">
                        {province.openMotions.length > 0 ? (
                          <span className="lr-status lr-status-accent">
                            {province.openMotions.length} open
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--lr-muted)]">0</span>
                        )}
                      </td>
                      <td className="text-right">
                        <Link
                          href={`/provinces/${province.provinceId}`}
                          className="lr-link text-xs font-semibold"
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {largestWeight === 0 ? (
            <p className="lr-meta mt-3">
              No provincial delegate currently holds voting weight in this world.
            </p>
          ) : null}
        </section>

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="provincial-powers-heading">
          <h2 id="provincial-powers-heading" className="lr-section-title">
            What a Provincial Assembly does
          </h2>
          <div className="lr-grid lr-grid-3 mt-4">
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Weighted delegations</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Each seated delegate speaks for one party organization and votes with the weight of
                its provincial units.
              </p>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Priorities and petitions</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Assemblies adopt a provincial priority, voice local petitions and send lawful
                requests to national institutions.
              </p>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Presiding officer</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Seated delegates elect one of their own to preside. The office is separate from the
                National Assembly and the provincial governorship.
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/provinces/governors" className="lr-btn lr-btn-sm">
              Provincial governors
            </Link>
            <Link href="/politics" className="lr-btn lr-btn-sm">
              Politics overview
            </Link>
            <Link href="/country/ter/region/P01" className="lr-btn lr-btn-sm">
              Regional profile
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
