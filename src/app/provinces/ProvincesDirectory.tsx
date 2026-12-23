import Link from "next/link";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import type { ProvincialDisplayData } from "@/lib/countries/ter/provincialAssemblyRead";
import { PROVINCES_NAV, SectionNav } from "@/components/lorsain/SectionNav";

function WeightBar({
  composition,
  totalWeight,
}: {
  composition: ProvincialDisplayData["provinces"][number]["composition"];
  totalWeight: number;
}) {
  if (totalWeight <= 0) {
    return (
      <div className="h-2.5 w-full rounded-full bg-[var(--lr-surface-muted)]" aria-hidden="true" />
    );
  }
  return (
    <div
      className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--lr-surface-muted)]"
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

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={PROVINCES_NAV} label="Provincial institutions" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Politics · Provincial institutions</p>
              <h1 className="lr-title mt-1">Provincial Assemblies</h1>
              <p className="lr-lede mt-2">
                Terena&apos;s provinces each seat one delegate per registered provincial party
                organization. Delegates vote with the weight of their organization&apos;s units,
                voice priorities and petitions, elect a presiding officer and ratify constitutional
                amendments.
              </p>
              <p className="mt-2 text-xs text-[var(--lr-muted)]">
                Turn {data.turn} · {data.date} · {data.provinces.length} provincial assemblies ·{" "}
                {totalSeats} seated delegates · {formatLorsainNumber(totalWeight)} total voting
                weight · {openMotions} open motions
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/assembly" className="lr-btn lr-btn-sm">
                National Assembly
              </Link>
              <Link href="/court" className="lr-btn lr-btn-sm">
                Constitutional Court
              </Link>
              <Link href="/constitution" className="lr-btn lr-btn-sm">
                Constitution
              </Link>
            </div>
          </div>
        </header>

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

        <div className="lr-grid lr-grid-2 mt-6">
          {data.provinces.map((province) => (
            <article key={province.provinceId} className="lr-card lr-card-pad flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold leading-tight">
                    <Link
                      href={`/provinces/${province.provinceId}`}
                      className="hover:text-[var(--lr-accent-ink)]"
                    >
                      {province.name}
                    </Link>
                  </h2>
                  <p className="mt-1 text-xs text-[var(--lr-muted)]">
                    Population {formatLorsainNumber(province.population)} · {province.seats} seated{" "}
                    {province.seats === 1 ? "delegate" : "delegates"} · weight{" "}
                    {formatLorsainNumber(province.totalWeight)}
                  </p>
                </div>
                {province.openMotions.length > 0 ? (
                  <span className="lr-status lr-status-accent shrink-0">
                    {province.openMotions.length} open
                  </span>
                ) : (
                  <span className="lr-status shrink-0">No open motions</span>
                )}
              </div>

              <div className="mt-4">
                <WeightBar composition={province.composition} totalWeight={province.totalWeight} />
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--lr-muted)]">
                  {province.composition.slice(0, 4).map((party) => (
                    <span key={party.partyId} className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full"
                        style={{ background: party.partyColor }}
                      />
                      {party.partyName} ({formatLorsainNumber(party.weight)})
                    </span>
                  ))}
                  {province.composition.length > 4 ? (
                    <span>+{province.composition.length - 4} more</span>
                  ) : null}
                </div>
              </div>

              <dl className="mt-4 border-t border-[var(--lr-divider)] pt-2 text-sm">
                <div className="lr-kv">
                  <dt>Presiding officer</dt>
                  <dd className="max-w-[62%] truncate text-right">
                    {province.presidingOfficer ? (
                      <>
                        {province.presidingOfficer.name}{" "}
                        <span className="text-xs text-[var(--lr-muted)]">
                          ({province.presidingOfficer.partyName})
                        </span>
                      </>
                    ) : (
                      <span className="text-[var(--lr-muted)]">No seated delegate</span>
                    )}
                  </dd>
                </div>
                <div className="lr-kv">
                  <dt>Provincial priority</dt>
                  <dd className="max-w-[62%] truncate text-right">
                    {province.priority ? (
                      province.priority.subject
                    ) : (
                      <span className="text-[var(--lr-muted)]">None adopted</span>
                    )}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/provinces/${province.provinceId}`}
                  className="lr-btn lr-btn-primary lr-btn-sm"
                >
                  Open assembly
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
