import Image from "next/image";
import Link from "next/link";
import { bypassNextImageOptimization } from "@/lib/images/bypassImageOptimization";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import type {
  ProvinceAssemblyView,
  ResolvedProvincialDelegate,
} from "@/lib/countries/ter/provincialAssemblyRead";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function DelegateAvatar({ delegate }: { delegate: ResolvedProvincialDelegate }) {
  if (delegate.avatarUrl) {
    return (
      <Image
        src={delegate.avatarUrl}
        alt=""
        width={40}
        height={40}
        loading="lazy"
        unoptimized={bypassNextImageOptimization(delegate.avatarUrl)}
        className="h-10 w-10 shrink-0 rounded-full border border-[var(--lr-card-border)] object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--lr-card-border)] bg-[var(--lr-surface-muted)] text-xs font-semibold text-[var(--lr-muted)]"
    >
      {delegate.seated ? initials(delegate.name) : "–"}
    </span>
  );
}

function DelegateCard({ delegate }: { delegate: ResolvedProvincialDelegate }) {
  const role = !delegate.seated
    ? "Vacant"
    : delegate.isPresidingOfficer
      ? delegate.presidingBasis === "elected"
        ? "Presiding officer"
        : "Presiding officer (senior delegate)"
      : "Delegate";
  const name =
    delegate.seated && delegate.href ? (
      <Link href={delegate.href} className="lr-link font-medium leading-snug">
        {delegate.name}
      </Link>
    ) : (
      <span
        className={`font-medium leading-snug ${delegate.seated ? "" : "text-[var(--lr-muted)]"}`}
      >
        {delegate.name}
      </span>
    );
  return (
    <li className="flex items-start gap-3 py-2.5">
      <DelegateAvatar delegate={delegate} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {name}
          {delegate.isPresidingOfficer ? (
            <span className="lr-status lr-status-accent">{role}</span>
          ) : null}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--lr-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: delegate.partyColor }}
            />
            {delegate.partyName}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">Voting weight {formatLorsainNumber(delegate.weight)}</span>
          {!delegate.isPresidingOfficer ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{role}</span>
            </>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function ProvinceComposition({ province }: { province: ProvinceAssemblyView }) {
  const totalWeight = province.totalWeight;
  return (
    <>
      <section className="lr-card lr-card-pad" aria-label="Weighted composition">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="lr-section-title">Weighted voting composition</h2>
            <p className="lr-meta mt-1">
              Each party organization&apos;s provincial units set its delegate&apos;s voting weight.
              These are weighted delegations, not elected legislative seats.
            </p>
          </div>
          <div className="text-right text-xs text-[var(--lr-muted)]">
            <p>
              {province.seats} seated {province.seats === 1 ? "delegate" : "delegates"} · quorum{" "}
              {province.quorum}
            </p>
            <p className="mt-0.5 tabular-nums">
              Total voting weight {formatLorsainNumber(totalWeight)}
            </p>
          </div>
        </div>

        <div className="mt-4">
          {totalWeight > 0 ? (
            <div
              className="flex h-4 w-full overflow-hidden rounded-full bg-[var(--lr-surface-muted)]"
              role="img"
              aria-label="Voting weight by party"
            >
              {province.composition.map((party) => (
                <span
                  key={party.partyId}
                  style={{
                    width: `${(party.weight / totalWeight) * 100}%`,
                    background: party.partyColor,
                  }}
                  title={`${party.partyName}: ${party.weight} voting weight`}
                />
              ))}
            </div>
          ) : (
            <div className="lr-empty">
              No seated delegates currently hold voting weight in this assembly.
            </div>
          )}
          {province.composition.length > 0 ? (
            <ul className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
              {province.composition.map((party) => (
                <li key={party.partyId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: party.partyColor }}
                    />
                    <span className="truncate">{party.partyName}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-[var(--lr-muted)]">
                    {formatLorsainNumber(party.weight)} weight ·{" "}
                    {totalWeight > 0
                      ? `${formatLorsainNumber((party.weight / totalWeight) * 100, 1)}%`
                      : "0%"}{" "}
                    · {party.delegates} {party.delegates === 1 ? "delegate" : "delegates"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="lr-card lr-card-pad" aria-label="Leadership and priority">
          <h2 className="lr-section-title">Leadership and priority</h2>
          <dl className="mt-3 text-sm">
            <div className="lr-kv !items-start">
              <dt>Presiding officer</dt>
              <dd className="text-right">
                {province.presidingOfficer ? (
                  <>
                    {province.presidingOfficer.href ? (
                      <Link href={province.presidingOfficer.href} className="lr-link font-medium">
                        {province.presidingOfficer.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{province.presidingOfficer.name}</span>
                    )}
                    <span className="block text-xs text-[var(--lr-muted)]">
                      {province.presidingOfficer.partyName} ·{" "}
                      {province.presidingOfficer.presidingBasis === "elected"
                        ? "elected by the assembly"
                        : "senior seated delegate"}
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--lr-muted)]">No seated delegate</span>
                )}
              </dd>
            </div>
            <div className="lr-kv !items-start">
              <dt>Provincial priority</dt>
              <dd className="max-w-[65%] text-right">
                {province.priority ? (
                  <>
                    <span className="font-medium">{province.priority.subject}</span>
                    <span className="block text-xs text-[var(--lr-muted)]">
                      Adopted turn {province.priority.adoptedTurn} · {province.priority.adoptedDate}
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--lr-muted)]">
                    No adopted provincial priority is recorded for this province.
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </section>

        <section className="lr-card lr-card-pad" aria-label="Institutional powers">
          <h2 className="lr-section-title">Institutional powers</h2>
          <ul className="mt-3 space-y-1.5 text-sm leading-relaxed text-[var(--lr-ink-muted)]">
            <li>Adopt a provincial priority that guides the assembly&apos;s public business.</li>
            <li>Voice petitions on matters within provincial competence.</li>
            <li>
              Send intergovernmental requests to national institutions where the constitutional
              order permits.
            </li>
            <li>
              Adopt constitutional memorials and ratify constitutional amendments province by
              province.
            </li>
            <li>Elect a presiding officer from among the seated delegates.</li>
          </ul>
          <p className="mt-3 text-xs text-[var(--lr-muted)]">
            Provincial delegates are a separate institution from the National Assembly and act
            within the operative division of powers.
          </p>
        </section>
      </div>

      <section className="lr-card lr-card-pad" aria-label="Delegation">
        <h2 className="lr-section-title">Delegation</h2>
        <p className="lr-meta mt-1">
          Seated delegates are resident party members. A vacant row has no eligible resident member
          or no organization weight.
        </p>
        {province.delegates.length === 0 ? (
          <div className="lr-empty mt-4">
            No provincial party organizations are registered in this province yet.
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--lr-divider)]">
            {province.delegates.map((delegate) => (
              <DelegateCard key={delegate.organizationId} delegate={delegate} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
