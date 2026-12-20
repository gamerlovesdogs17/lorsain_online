"use client";

import { apiErrorText } from "@/lib/errors/catalog";
import { useState, useEffect, useMemo, useRef } from "react";
import { type CountryId } from "@/lib/constants/countriesCore";
import { COUNTRY_CLIENT_CONFIGS, getCountryDisplayName } from "@/lib/constants/countryClientConfig";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getPartyLabel } from "@/lib/utils/politics";
import { ladderWidthPct } from "@/lib/politicians/ladder";
import { Avatar } from "@/components/Avatar";
import { Skeleton } from "@/components/ui";
import { formatLorsainCompact } from "@/lib/currency/lorsainCurrency";
import { PartyChip } from "@/app/congress/components/CongressShared";
import { politiciansApiUrl } from "@/lib/urls";
import type { PoliticianData } from "@/lib/politicians/types";
import { countryHasFeature } from "@/lib/countries/rules/countryFeatures";

interface Props {
  initialPoliticians: PoliticianData[];
  initialStats: { playerCount: number; nppCount: number };
}

type SortOption = "npi" | "favorability" | "funds" | "office" | "name" | "party";
type OfficeFilter = "all" | "federal_exec" | "congress" | "state" | "citizen";

function getOfficeFilters(countryCode: string): { value: OfficeFilter; label: string }[] {
  const cid = countryCode.toUpperCase() as CountryId;
  const config = COUNTRY_CLIENT_CONFIGS[cid];
  const legislatureName = config?.legislature?.name ?? "Assembly";
  const isUS = countryHasFeature("usUi", cid);
  const subNationalLabel = isUS ? "State" : "Region";
  return [
    { value: "all", label: "All offices" },
    { value: "federal_exec", label: "Executive" },
    { value: "congress", label: legislatureName },
    { value: "state", label: subNationalLabel },
    { value: "citizen", label: "Private citizen" },
  ];
}

/** Higher = more senior office. Used for sort-by-position. */
function getOfficeRank(officeType: string | null): number {
  switch (officeType) {
    case "president":
    case "primeMinister":
    // IE Uachtarán is head of state — same tier as US president / UK PM.
    case "uachtaran":
      return 0;
    case "vicePresident":
      return 1;
    case "senate":
    case "sangiin":
    // IE Seanad — upper-chamber tier.
    case "seanad":
      return 2;
    case "governor":
    case "ministerPresident":
      return 3;
    case "house":
    case "commons":
    case "shugiin":
    case "bundestag":
    // IE Dáil — lower-chamber tier.
    case "dail":
      return 4;
    case "stateSenate":
    case "regionalCouncil":
    case "landtag":
    case "peoplesCongress":
    // IE Local Council — sub-national chamber tier.
    case "localCouncil":
      return 5;
    case "npcDelegate":
      return 4;
    default:
      return 6; // Private Citizen
  }
}

function getFavTone(fav: number): string {
  if (fav >= 60) return "text-[var(--success)]";
  if (fav >= 40) return "text-[var(--warning)]";
  return "text-[var(--error)]";
}

const SELECT_CLASS =
  "h-9 rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 text-sm font-medium text-[var(--foreground)] outline-none transition-colors hover:border-[var(--primary-border)] focus:border-[var(--primary-border)]";

export default function PoliticiansClient({ initialPoliticians, initialStats }: Props) {
  const { code } = useParams<{ code: string }>();
  const [politicians, setPoliticians] = useState<PoliticianData[]>(initialPoliticians);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("npi");
  const [hideNPPs, setHideNPPs] = useState(true);
  const [partyFilter, setPartyFilter] = useState("all");
  const [officeFilter, setOfficeFilter] = useState<OfficeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [stats, setStats] = useState(initialStats);

  // Skip the first fetch — server already provided initial data.
  // Re-fetch only when the user switches country.
  const isInitialRender = useRef(true);

  const effectiveCountry = code?.toLowerCase() ?? "us";

  // Build a map from party sequentialId to party name
  const partyNameMap = useMemo(() => {
    const map = new Map<string, string>();
    politicians.forEach((p) => {
      if (p.partyName && !map.has(p.party)) {
        map.set(p.party, p.partyName);
      }
    });
    return map;
  }, [politicians]);

  const partyOptions = useMemo(() => {
    const seen = new Set<string>();
    politicians.forEach((p) => seen.add(p.party));
    // Sort by party name for better UX
    const sorted = [...seen].sort((a, b) => {
      const nameA = partyNameMap.get(a) ?? getPartyLabel(a);
      const nameB = partyNameMap.get(b) ?? getPartyLabel(b);
      return nameA.localeCompare(nameB);
    });
    return ["all", ...sorted];
  }, [politicians, partyNameMap]);

  useEffect(() => {
    if (isInitialRender.current) {
      isInitialRender.current = false;
      return;
    }
    const fetchPoliticians = async () => {
      try {
        setLoading(true);
        const res = await fetch(politiciansApiUrl(effectiveCountry));
        const data = await res.json();
        if (res.ok) {
          setPoliticians(data.politicians);
          setStats({ playerCount: data.playerCount, nppCount: data.nppCount });
        } else {
          setError(apiErrorText(data, "Failed to fetch politicians"));
        }
      } catch {
        setError("Network error - please try again");
      } finally {
        setLoading(false);
      }
    };
    fetchPoliticians();
  }, [effectiveCountry]);

  const filteredPoliticians = useMemo(() => {
    return politicians.filter((p) => {
      if (hideNPPs && p.isNPP) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!p.name.toLowerCase().includes(q) && !p.homeStateName.toLowerCase().includes(q))
          return false;
      }

      if (partyFilter !== "all") {
        if (p.party.toLowerCase() !== partyFilter.toLowerCase()) return false;
      }

      if (officeFilter !== "all") {
        const type = p.officeType;
        switch (officeFilter) {
          case "federal_exec":
            if (
              !type ||
              !["president", "vicePresident", "primeMinister", "taoiseach", "uachtaran"].includes(
                type
              )
            )
              return false;
            break;
          case "congress":
            if (
              !type ||
              ![
                "senate",
                "house",
                "commons",
                "shugiin",
                "sangiin",
                "bundestag",
                "dail",
                "seanad",
              ].includes(type)
            )
              return false;
            break;
          case "state":
            if (
              !type ||
              ![
                "governor",
                "stateSenate",
                "regionalCouncil",
                "landtag",
                "ministerPresident",
                "peoplesCongress",
                "localCouncil",
              ].includes(type)
            )
              return false;
            break;
          case "citizen":
            if (type !== null) return false;
            break;
        }
      }

      return true;
    });
  }, [politicians, hideNPPs, searchQuery, partyFilter, officeFilter]);

  const sortedPoliticians = useMemo(() => {
    return [...filteredPoliticians].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return a.name.localeCompare(b.name);
        case "npi":
          return (
            b.nationalInfluence - a.nationalInfluence || b.politicalInfluence - a.politicalInfluence
          );
        case "favorability":
          return b.favorability - a.favorability || b.nationalInfluence - a.nationalInfluence;
        case "funds":
          // NPPs have null funds — push them to the bottom
          return (b.funds ?? -1) - (a.funds ?? -1);
        case "office":
          return (
            getOfficeRank(a.officeType) - getOfficeRank(b.officeType) ||
            b.politicalInfluence - a.politicalInfluence
          );
        case "party":
          return a.party.localeCompare(b.party) || b.politicalInfluence - a.politicalInfluence;
        default:
          return 0;
      }
    });
  }, [filteredPoliticians, sortBy]);

  const maxNPI = useMemo(() => {
    if (sortedPoliticians.length === 0) return 1;
    return Math.max(...sortedPoliticians.map((p) => p.nationalInfluence), 1);
  }, [sortedPoliticians]);

  const isRankedSort = sortBy === "npi" || sortBy === "favorability" || sortBy === "funds";
  const showFunds = sortBy === "funds";

  const hasActiveFilters =
    !hideNPPs || partyFilter !== "all" || officeFilter !== "all" || searchQuery.trim() !== "";

  function resetFilters() {
    setHideNPPs(true);
    setPartyFilter("all");
    setOfficeFilter("all");
    setSearchQuery("");
  }

  const countryId = effectiveCountry.toUpperCase() as CountryId;
  const countryName = getCountryDisplayName(countryId);
  const hasCountryConfig = Object.prototype.hasOwnProperty.call(COUNTRY_CLIENT_CONFIGS, countryId);

  return (
    <div className="lr-page">
      <main className="lr-container overflow-x-hidden py-8 pb-16">
        <header className="lr-banner lr-banner-pad mb-5 overflow-hidden">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
            <div className="min-w-0">
              <p className="lr-eyebrow">
                {hasCountryConfig ? `${countryName} · ` : ""}Political directory
              </p>
              <h1 className="lr-title mt-2">Politicians</h1>
              <p className="lr-lede mt-2 max-w-2xl">
                Assembly members, ministers, regional leaders and private citizens shaping the
                republic. Search the roster, compare influence and open a full political profile.
              </p>
            </div>
            <div className="relative w-full max-w-sm sm:w-80">
              <svg
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"
                />
              </svg>
              <input
                type="text"
                placeholder="Search by name or region…"
                aria-label="Search politicians"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-md border border-[#2d4158] bg-[#0b1625]/80 py-2.5 pl-9 pr-9 text-sm text-[#eef2f8] placeholder:text-[#8494a8] outline-none transition-colors focus:border-[#c9a227]"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
                  aria-label="Clear search"
                >
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
            <span className="lr-pill lr-pill-gold">
              {sortedPoliticians.length} of {politicians.length} shown
            </span>
            <span className="lr-pill">{stats.playerCount} players</span>
            <span className="lr-pill">{stats.nppCount} non-player politicians</span>
          </div>
        </header>

        {/* One compact toolbar row of dropdowns and the gold Players-only switch. */}
        <div className="lr-card sticky top-[72px] z-30 mb-5 flex flex-wrap items-center gap-2.5 px-3.5 py-3 backdrop-blur supports-[backdrop-filter]:bg-[var(--card)]/90">
          <label className="sr-only" htmlFor="politicians-party-filter">
            Party
          </label>
          <select
            id="politicians-party-filter"
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            className={SELECT_CLASS}
          >
            {partyOptions.map((party) => (
              <option key={party} value={party}>
                {party === "all"
                  ? "All parties"
                  : (partyNameMap.get(party) ?? getPartyLabel(party))}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="politicians-office-filter">
            Office
          </label>
          <select
            id="politicians-office-filter"
            value={officeFilter}
            onChange={(e) => setOfficeFilter(e.target.value as OfficeFilter)}
            className={SELECT_CLASS}
          >
            {getOfficeFilters(effectiveCountry).map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="politicians-sort">
            Sort
          </label>
          <select
            id="politicians-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className={SELECT_CLASS}
          >
            <option value="npi">Sort: National influence</option>
            <option value="favorability">Sort: Favorability</option>
            <option value="funds">Sort: Campaign funds</option>
            <option value="office">Sort: Office rank</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="party">Sort: Party</option>
          </select>
          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="text-sm font-medium text-[var(--primary-ink)] underline-offset-4 transition-colors hover:text-[var(--gold)] hover:underline"
            >
              Clear filters
            </button>
          )}
          <span className="flex-1" />
          <button
            onClick={() => setHideNPPs((v) => !v)}
            aria-pressed={hideNPPs}
            className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${
              hideNPPs
                ? "border-[var(--gold)]/60 bg-[var(--gold)]/10 text-[var(--gold)]"
                : "border-[var(--card-border)] bg-[var(--card-muted)] text-[var(--muted)] hover:border-[var(--gold)]/40 hover:text-[var(--foreground)]"
            }`}
          >
            <span
              className={`relative h-3.5 w-7 rounded-full transition-colors ${
                hideNPPs ? "bg-[var(--gold)]/40" : "bg-[var(--track)]"
              }`}
              aria-hidden
            >
              <span
                className={`absolute top-0.5 h-2.5 w-2.5 rounded-full transition-all ${
                  hideNPPs ? "right-0.5 bg-[var(--gold)]" : "left-0.5 bg-[var(--muted)]"
                }`}
              />
            </span>
            Players only
          </button>
        </div>

        {error && (
          <div className="lr-card mb-5 flex items-center gap-2 border-[var(--error)]/60 p-4 text-sm text-[var(--error)]">
            <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            {error}
          </div>
        )}

        {loading && !error && (
          <div className="lr-card overflow-hidden">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-4 border-b border-[var(--card-border)]/50 px-4 py-3 last:border-b-0"
              >
                <Skeleton className="h-9 w-9 shrink-0 rounded-md" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-1/3" />
                  <Skeleton className="h-2.5 w-1/4" />
                </div>
                <Skeleton className="h-2 w-28" />
              </div>
            ))}
          </div>
        )}

        {!loading && !error && (
          <>
            {sortedPoliticians.length === 0 ? (
              <div className="lr-empty">
                <h3 className="lr-section-title text-[var(--foreground)]">No politicians found</h3>
                <p className="mx-auto mt-2 max-w-sm">
                  No public figures match these filters. Adjust the search or clear the filters to
                  see the full roster.
                </p>
                <button onClick={resetFilters} className="lr-btn lr-btn-primary mt-5">
                  Clear all filters
                </button>
              </div>
            ) : (
              <div className="lr-table-wrap overflow-hidden">
                <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_4.5rem] items-center gap-2.5 border-b border-[var(--card-border)] bg-[var(--card-muted)] px-3 py-2.5 text-sm font-semibold text-[var(--foreground)] sm:grid-cols-[2.5rem_minmax(0,1.5fr)_8.5rem_5.5rem] sm:gap-3.5 sm:px-4 lg:grid-cols-[2.75rem_minmax(0,1.5fr)_9rem_minmax(0,1fr)_8.5rem_5.5rem]">
                  <span className="text-right font-mono text-xs uppercase tracking-wider text-[var(--muted)]">
                    #
                  </span>
                  <span className="lr-label !text-[var(--foreground)]">Name</span>
                  <span className="lr-label hidden !text-[var(--foreground)] lg:block">Party</span>
                  <span className="lr-label hidden !text-[var(--foreground)] lg:block">Office</span>
                  <span className="lr-label hidden !text-[var(--foreground)] sm:block">
                    Influence
                  </span>
                  <span
                    className="lr-label text-right !text-[var(--foreground)]"
                    title={
                      showFunds
                        ? undefined
                        : "Green at 60% and above, amber from 40%, red below 40%."
                    }
                  >
                    {showFunds ? "Funds" : "Favorability"}
                  </span>
                </div>
                {sortedPoliticians.map((politician, index) => {
                  const leader = isRankedSort && index === 0;
                  return (
                    <Link
                      key={politician.id}
                      href={
                        politician.isNPP
                          ? `/politicians/npp/${politician.id}`
                          : `/character/${politician.sequentialId ?? politician.id}`
                      }
                      className="grid grid-cols-[1.75rem_minmax(0,1fr)_4.5rem] items-center gap-2.5 border-b border-[var(--card-border)]/50 px-3 py-3 transition-colors last:border-b-0 hover:bg-[var(--card-elevated)] sm:grid-cols-[2.5rem_minmax(0,1.5fr)_8.5rem_5.5rem] sm:gap-3.5 sm:px-4 lg:grid-cols-[2.75rem_minmax(0,1.5fr)_9rem_minmax(0,1fr)_8.5rem_5.5rem]"
                    >
                      <span
                        className={`text-right font-mono text-sm font-semibold tabular-nums ${
                          leader
                            ? "text-[var(--gold)]"
                            : isRankedSort
                              ? "text-[var(--muted)]"
                              : "text-[var(--muted)]/60"
                        }`}
                      >
                        {isRankedSort || sortBy === "office" ? index + 1 : "·"}
                      </span>

                      <span className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          url={politician.avatarUrl}
                          name={politician.name}
                          size="h-9 w-9"
                          className="shrink-0 rounded-md border border-[var(--card-border)]"
                        />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-[var(--foreground)]">
                              {politician.name}
                            </span>
                            {!politician.isNPP && (
                              <span className="lr-pill lr-pill-gold shrink-0 !px-1.5 !py-px text-[0.6rem] font-bold uppercase tracking-wider">
                                PLAYER
                              </span>
                            )}
                            {politician.isAdmin && (
                              <span className="lr-pill shrink-0 !border-[var(--warning)]/50 !text-[var(--warning)] !px-1.5 !py-px text-[0.6rem] font-bold uppercase tracking-wider">
                                Admin
                              </span>
                            )}
                            {politician.isModerator && !politician.isAdmin && (
                              <span className="lr-pill shrink-0 !border-[var(--info)]/50 !text-[var(--info)] !px-1.5 !py-px text-[0.6rem] font-bold uppercase tracking-wider">
                                Moderator
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-xs text-[var(--muted)]">
                            {politician.homeStateName}
                            <span className="sm:hidden">
                              {" · NPI "}
                              {politician.nationalInfluence.toFixed(1)}
                            </span>
                            <span className="lg:hidden">
                              {" · "}
                              {politician.partyName ?? getPartyLabel(politician.party)}
                              {politician.currentOffice ? ` · ${politician.currentOffice}` : ""}
                            </span>
                          </span>
                        </span>
                      </span>

                      <span className="hidden min-w-0 lg:block">
                        <PartyChip
                          partyName={politician.partyName ?? getPartyLabel(politician.party)}
                          partyColor={politician.partyColor ?? "#888888"}
                          partyId={politician.party}
                          countryId={politician.countryId}
                        />
                      </span>

                      <span className="hidden truncate text-sm font-semibold text-[var(--foreground)]/90 lg:block">
                        {politician.currentOffice || (
                          <span className="font-normal italic text-[var(--muted)]">
                            Private citizen
                          </span>
                        )}
                      </span>

                      <span className="hidden min-w-0 sm:block">
                        <span className="mb-1 flex items-baseline justify-between font-mono text-xs text-[var(--muted)]">
                          <abbr
                            title="National Political Influence"
                            className="cursor-help no-underline"
                          >
                            NPI
                          </abbr>
                          <span className="font-semibold text-[var(--foreground)]">
                            {politician.nationalInfluence.toFixed(1)}
                          </span>
                        </span>
                        <span className="block h-1.5 overflow-hidden rounded-full bg-[var(--track)]">
                          <span
                            className={`block h-1.5 rounded-full ${
                              leader ? "bg-[var(--gold)]" : "bg-[var(--primary)]"
                            }`}
                            style={{
                              width: `${ladderWidthPct(politician.nationalInfluence, maxNPI)}%`,
                            }}
                          />
                        </span>
                      </span>

                      <span
                        className={`text-right font-mono text-sm tabular-nums ${
                          showFunds ? "text-[var(--success)]" : getFavTone(politician.favorability)
                        }`}
                      >
                        {showFunds
                          ? politician.funds !== null
                            ? formatLorsainCompact(politician.funds)
                            : "—"
                          : `${politician.favorability.toFixed(0)}%`}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
