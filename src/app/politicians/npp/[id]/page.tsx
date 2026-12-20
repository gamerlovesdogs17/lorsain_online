import { sitePageTitle } from "@/lib/siteBrand";
import { displayCanadianRegionCode } from "@/lib/countries/ca/regionCodes";
import { CDN_LOGO_URL } from "@/lib/images/staticCdnAssets";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import Link from "next/link";
import { getDb } from "@/lib/mongodb";
import { parseNppId } from "@/lib/utils/profileUrls";
import { formatMoney } from "@/lib/ui/numbers";
import { formatLorsainCompact } from "@/lib/currency/lorsainCurrency";
import { isActiveLorsainCountry } from "@/lib/countries/ter/activeCountry";
import { getCurrencyPrefix } from "@/lib/utils/budgetCalculations";
import type { NPP } from "@/lib/db/types/npp";
import type { PoliticalParty } from "@/lib/db/types/party";
import { deriveCeoArchetype } from "@/lib/npp/ceoArchetype";
import {
  ceoLevel,
  ceoNextLevelGate,
  ceoOverheadDiscountPp,
  ceoProfitShareCap,
} from "@/lib/corporations/rules/nppCeoCareer";
import {
  DEFAULT_CEO_ALIGNMENT,
  ceoAlignmentEffects,
  effectiveSubsidiaryGovernanceGrade,
  type CeoCompensationTier,
} from "@/lib/corporations/rules/subsidiaryGovernance";
import { ceoCompetenceProfile } from "@/lib/corporations/rules/ceoCompetence";
import { corporationLane } from "@/lib/corporations/caretakerCeo";
import { getPartyColor, getPartyHex, ensureReadableOnDark } from "@/lib/utils/politics";
import { getOfficeLabel } from "@/lib/utils/officeTitle";
import { CaucusAffiliationBadge } from "@/components/party/CaucusAffiliationBadge";
import { loadProfileCaucusAffiliation } from "@/lib/caucus/affiliations";
import { PolicyDisplay } from "@/components/PolicyDisplay";
import { regionUrl, partyUrl } from "@/lib/urls";
import { getSiteUrl } from "@/lib/siteMetadata";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { NppForecastCard } from "./NppForecastCard";
import { NppCapitalPanel } from "./NppCapitalPanel";
import { bypassNextImageOptimization } from "@/lib/images/bypassImageOptimization";
import { NPP_MAX_DONOR_BASE_LEVEL } from "@/lib/npp/actionAi";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { statesCollection } from "@/lib/db/repositories/states";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppsCollection } from "@/lib/db/repositories/npps";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const parsed = parseNppId(id);
  if (!parsed) return {};

  const db = await getDb();
  const projection = {
    name: 1,
    party: 1,
    homeState: 1,
    countryId: 1,
    avatarUrl: 1,
    currentOffice: 1,
  } as const;

  let npp: NPP | null = null;
  if (parsed.type === "sequential") {
    npp = await nppsCollection(db).findOne({ sequentialId: parsed.value }, { projection });
  } else if (ObjectId.isValid(parsed.value)) {
    npp = await nppsCollection(db).findOne({ _id: new ObjectId(parsed.value) }, { projection });
  }
  if (!npp) return {};

  const officeLabel = getOfficeLabel(npp.currentOffice);
  const title = sitePageTitle(`${npp.name}`);
  const description = `${officeLabel} · ${npp.party} · ${npp.homeState}${npp.countryId ? `, ${npp.countryId}` : ""}. Non-player politician.`;
  const url = `${getSiteUrl()}/politicians/npp/${id}`;
  const image = npp.avatarUrl || CDN_LOGO_URL;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      type: "profile",
      url,
      images: [{ url: image, width: 512, height: 512, alt: npp.name }],
    },
    twitter: { card: "summary", title, description, images: [image] },
  };
}

function StatMeter({
  value,
  max = 100,
  fillClass,
}: {
  value: number;
  max?: number;
  fillClass: string;
}) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--track)]">
      <div
        className={`h-full rounded-full ${fillClass} transition-all duration-500`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

async function getNPPData(id: string) {
  const parsed = parseNppId(id);
  if (!parsed) return null;

  const db = await getDb();

  let npp: NPP | null = null;

  if (parsed.type === "sequential") {
    npp = await nppsCollection(db).findOne({ sequentialId: parsed.value });
  } else {
    if (!ObjectId.isValid(parsed.value)) return null;
    npp = await nppsCollection(db).findOne({ _id: new ObjectId(parsed.value) });

    if (npp?.sequentialId) {
      redirect(`/politicians/npp/${npp.sequentialId}`);
    }
  }

  if (!npp) return null;

  const homeState = await statesCollection(db).findOne({
    _id: npp.homeState,
    countryId: npp.countryId,
  });
  let party: PoliticalParty | null = null;
  if (npp.party && npp.party !== "independent") {
    const partySeqId = parseInt(npp.party, 10);
    const nppCountry = npp.countryId ?? "US";
    if (!isNaN(partySeqId)) {
      party = await politicalPartiesCollection(db).findOne({
        sequentialId: partySeqId,
        countryId: nppCountry,
      });
    }
  }

  // Corporation this NPP currently runs as CEO, if any (parity with politician
  // profiles that surface office). ceoId holds the NPP _id when ceoType === "npp".
  const ledCorp = await corporationsCollection(db).findOne(
    { ceoType: "npp", ceoId: npp._id, ceoVacant: { $ne: true } },
    {
      projection: {
        name: 1,
        sequentialId: 1,
        type: 1,
        ceoHistory: 1,
        ceoPay: 1,
        ceoSalary: 1,
        operatorPolicy: 1,
        governanceRating: 1,
        managementOverheadPp: 1,
        boardOfDirectors: 1,
        boardReputation: 1,
        boardScandals: 1,
      },
    }
  );
  let ledCorporation: {
    name: string;
    sequentialId?: number;
    type?: string;
    lane?: string;
    tenureStartTurn?: number;
    ceoSalary?: number;
    ceoLevel?: number;
    alignment?: number;
    compensationTier?: CeoCompensationTier;
    governanceGrade?: string;
    managementOverheadPp?: number;
  } | null = null;
  if (ledCorp) {
    const openTenure = (ledCorp.ceoHistory ?? []).find(
      (t) =>
        t.ceoType === "npp" && t.holderId?.toString() === npp._id.toString() && t.endTurn == null
    );
    const lane = corporationLane(ledCorp);
    const laneRec = lane ? npp.ceoTrackRecord?.[lane] : undefined;
    const boardSeats = ledCorp.boardOfDirectors ?? [];
    ledCorporation = {
      name: ledCorp.name,
      sequentialId: ledCorp.sequentialId,
      type: ledCorp.type,
      lane: lane ?? undefined,
      tenureStartTurn: openTenure?.startTurn,
      ceoSalary: ledCorp.ceoSalary,
      ceoLevel: ledCorp.ceoPay?.level ?? ceoLevel(laneRec),
      alignment: ledCorp.ceoPay?.alignment ?? DEFAULT_CEO_ALIGNMENT,
      compensationTier: ledCorp.operatorPolicy?.compensationTier ?? "market",
      governanceGrade: effectiveSubsidiaryGovernanceGrade({
        storedRating: ledCorp.governanceRating,
        boardSeatsFilled: boardSeats.filter((s) => s.directorCharacterId != null).length,
        boardSeatTotal: boardSeats.length,
        boardReputation: ledCorp.boardReputation,
        boardScandals: ledCorp.boardScandals,
        kpisMet: laneRec?.kpisMet,
        kpisMissed: laneRec?.kpisMissed,
      }),
      managementOverheadPp: ledCorp.managementOverheadPp ?? 0,
    };
  }

  return { npp, homeState, party, ledCorporation, db };
}

export default async function NppProfilePage({ params }: PageProps) {
  const { id } = await params;
  const [data, viewer] = await Promise.all([getNPPData(id), getAuthUserWithCharacter()]);

  if (!data) notFound();

  const viewerHasCharacter = !!viewer && viewer.hasCharacter && !!viewer.character;

  const { npp, homeState, party, ledCorporation, db } = data;
  const affiliation = party
    ? await loadProfileCaucusAffiliation(
        db,
        !!viewer,
        { _id: npp._id, countryId: party.countryId, party: npp.party, factionId: npp.factionId },
        true,
        "npp"
      )
    : null;
  const ceoArchetype = npp.personality ? deriveCeoArchetype(npp.personality) : null;
  const ceoStyleLabel = ceoArchetype
    ? {
        aggressive: "Aggressive",
        cautious: "Cautious",
        innovator: "Innovator",
        costCutter: "Cost-cutter",
      }[ceoArchetype]
    : null;
  const partyColor = party?.color ?? null;
  const partyHex = getPartyHex(npp.party, partyColor ?? undefined);
  const partyName = party?.name ?? (npp.party === "independent" ? "Independent" : npp.party);
  const stateName = homeState?.name ?? npp.homeState;
  const officeLabel = getOfficeLabel(npp.currentOffice);
  const isTerena = isActiveLorsainCountry(npp.countryId ?? "");
  const directoryHref = isTerena ? "/country/ter/politicians" : "/politicians";
  const favorability = npp.favorability ?? 50;
  const influence = npp.politicalInfluence ?? 0;

  // Campaign funds are denominated in the NPP's home currency.
  const funds = npp.funds ?? 0;
  const nppCurrencySymbol = getCurrencyPrefix(npp.countryId ?? "TER");
  const campaignFundsDisplay = isTerena
    ? formatLorsainCompact(funds)
    : formatMoney(funds, { compact: true, symbol: nppCurrencySymbol });
  const donorBaseLevel = npp.donorBaseLevel ?? 0;
  const actionPoints = npp.actionPoints ?? 0;

  const loyalty = npp.personality?.loyalty ?? 0;
  const ambition = npp.personality?.ambition ?? 0;
  const stubbornness = npp.personality?.stubbornness ?? 0;

  const trackRows = Object.entries(npp.ceoTrackRecord ?? {})
    .filter(([, rec]) => rec && (rec.turns ?? 0) > 0)
    .map(([lane, rec]) => ({
      lane,
      level: ceoLevel(rec),
      turns: rec.turns ?? 0,
      relMarginPp: Math.round((rec.relMarginPp ?? 0) * 10) / 10,
      kpisMet: rec.kpisMet ?? 0,
      kpisMissed: rec.kpisMissed ?? 0,
    }))
    .sort((a, b) => b.level - a.level || b.turns - a.turns || a.lane.localeCompare(b.lane));

  const primaryCeoLevel = ledCorporation?.ceoLevel ?? trackRows[0]?.level ?? 1;
  const activeTier: CeoCompensationTier = ledCorporation?.compensationTier ?? "market";
  const activeAlignment = ledCorporation?.alignment ?? DEFAULT_CEO_ALIGNMENT;
  const activeComp = ceoCompetenceProfile(primaryCeoLevel, activeAlignment, activeTier);
  const activeAlignEffects = ceoAlignmentEffects(activeAlignment, activeTier);
  const activeOverheadDiscountPp =
    ledCorporation != null
      ? Math.round(
          ceoOverheadDiscountPp(primaryCeoLevel, ledCorporation.managementOverheadPp ?? 0) * 100
        ) / 100
      : 0;
  const nextGate = ceoNextLevelGate(primaryCeoLevel);
  const profitShareCapPct = Math.round(ceoProfitShareCap(primaryCeoLevel) * 100);
  const showExecutiveCard = ledCorporation != null || trackRows.length > 0;

  const polity = isTerena ? "the Republic of Terena" : "the game world";
  const bio = npp.retiredAt
    ? `${npp.name} is a retired non-player politician (NPP) who previously ${officeLabel === "Private Citizen" ? "served in various capacities" : `held the office of ${officeLabel}`}. NPPs are AI-controlled figures that populate the political landscape of ${polity}.`
    : `${npp.name} is a non-player politician (NPP), an AI-controlled figure in ${polity}. ${officeLabel === "Private Citizen" ? "Currently not holding office" : `Currently serving as ${officeLabel}`}. NPPs contest elections, hold office and vote on legislation autonomously.`;

  return (
    <div className="lr-page">
      <main className="lr-container space-y-6 overflow-x-hidden py-8 pb-16">
        <Link
          href={directoryHref}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted)] transition-colors hover:text-[var(--gold)]"
        >
          ← Back to politicians
        </Link>

        {/* Profile header */}
        <header className="lr-card overflow-hidden">
          <div className="h-1.5 w-full" style={{ backgroundColor: partyHex }} />

          <div className="flex flex-col gap-6 px-5 py-6 sm:flex-row sm:items-start sm:px-7 sm:py-7">
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--card-border)] bg-[var(--card-elevated)] font-sans text-4xl font-extrabold text-[var(--lr-ink-soft)]">
              {npp.avatarUrl ? (
                <Image
                  src={npp.avatarUrl}
                  alt={npp.name}
                  fill
                  className="object-cover"
                  unoptimized={bypassNextImageOptimization(npp.avatarUrl)}
                />
              ) : (
                npp.name.charAt(0).toUpperCase()
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="lr-eyebrow">
                Non-player politician · {isTerena ? "Republic of Terena" : "Public profile"}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="lr-title break-words">{npp.name}</h1>
                <span className="lr-pill">NPP</span>
                {npp.retiredAt && (
                  <span className="lr-pill !border-[var(--warning)]/50 !text-[var(--warning)]">
                    Retired
                  </span>
                )}
              </div>

              <p className="mt-2 text-base font-medium text-[var(--accent)]">{officeLabel}</p>

              <div className="mb-4 mt-4 flex flex-wrap gap-2">
                {npp.party === "independent" ? (
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${getPartyColor(npp.party)}`}
                  >
                    Independent
                  </span>
                ) : party ? (
                  <Link
                    href={partyUrl(party.countryId, party.sequentialId)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-80 ${getPartyColor(npp.party, partyColor ?? undefined)}`}
                    style={
                      partyColor
                        ? {
                            borderColor: `${partyColor}60`,
                            color: ensureReadableOnDark(partyColor),
                            backgroundColor: `${partyColor}18`,
                          }
                        : {}
                    }
                  >
                    {party.name}
                  </Link>
                ) : (
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${getPartyColor(npp.party)}`}
                  >
                    {npp.party.charAt(0).toUpperCase() + npp.party.slice(1)}
                  </span>
                )}

                {affiliation && party && (
                  <CaucusAffiliationBadge
                    affiliation={affiliation}
                    countryId={party.countryId}
                    partyId={String(party.sequentialId)}
                    canViewCaucus
                  />
                )}

                <Link
                  href={regionUrl(npp.countryId ?? "TER", npp.homeState)}
                  className="lr-pill transition-colors hover:border-[var(--primary-border)] hover:text-[var(--foreground)]"
                >
                  {displayCanadianRegionCode(homeState?.name || npp.homeState)}
                </Link>
              </div>

              <p className="max-w-prose border-l-2 border-[var(--gold)] pl-3 text-sm italic leading-relaxed text-[var(--muted)]">
                {bio}
              </p>
            </div>
          </div>
        </header>

        {/* Cross-pressure forecast (Phase 4 prediction snapshot) */}
        <NppForecastCard nppId={npp._id} />

        {/* Capital actions for authenticated players */}
        {viewerHasCharacter && !npp.retiredAt && (
          <NppCapitalPanel nppId={npp._id.toString()} nppName={npp.name} />
        )}

        {/* Political Standing + Details */}
        <div className="grid gap-5 lg:grid-cols-3">
          <section className="lr-card lr-card-pad lg:col-span-2">
            <p className="lr-eyebrow">Standing</p>
            <h2 className="lr-section-title mt-1">Political standing</h2>

            <div className="mt-5 space-y-5">
              <div>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="text-[var(--muted)]">Favorability</span>
                  <span className="font-mono font-bold tabular-nums text-[var(--foreground)]">
                    {favorability.toFixed(1)} / 100
                  </span>
                </div>
                <StatMeter
                  value={favorability}
                  max={100}
                  fillClass={
                    favorability >= 60
                      ? "bg-[var(--success)]"
                      : favorability >= 40
                        ? "bg-[var(--warning)]"
                        : "bg-[var(--error)]"
                  }
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="text-[var(--muted)]">Political influence</span>
                  <span className="font-mono font-bold tabular-nums text-[var(--foreground)]">
                    {influence.toFixed(1)} / 100
                  </span>
                </div>
                <StatMeter value={influence} max={100} fillClass="bg-[var(--primary)]" />
              </div>
            </div>
          </section>

          <section className="lr-card lr-card-pad">
            <p className="lr-eyebrow">At a glance</p>
            <h2 className="lr-section-title mt-1">Details</h2>
            <dl className="mt-4 divide-y divide-[var(--card-border)]/70 text-sm">
              <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-2.5">
                <dt className="lr-label !tracking-wider">Office</dt>
                <dd className="text-[var(--foreground)]">{officeLabel}</dd>
              </div>
              <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-2.5">
                <dt className="lr-label !tracking-wider">Party</dt>
                <dd className="text-[var(--foreground)]">{partyName}</dd>
              </div>
              <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-2.5">
                <dt className="lr-label !tracking-wider">{isTerena ? "Region" : "State"}</dt>
                <dd className="text-[var(--foreground)]">{stateName}</dd>
              </div>
              <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-2.5">
                <dt className="lr-label !tracking-wider">Type</dt>
                <dd className="text-[var(--foreground)]">Non-player politician</dd>
              </div>
              {ledCorporation && (
                <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-2.5">
                  <dt className="lr-label !tracking-wider">CEO of</dt>
                  <dd className="text-[var(--foreground)]">
                    <Link
                      href={`/corporation/${ledCorporation.sequentialId ?? ""}`}
                      className="lr-link font-medium"
                    >
                      {ledCorporation.name}
                    </Link>
                    {ledCorporation.tenureStartTurn != null && (
                      <span className="text-[var(--muted)]">
                        {" "}
                        · since turn {ledCorporation.tenureStartTurn}
                      </span>
                    )}
                  </dd>
                </div>
              )}
              {ledCorporation && ceoStyleLabel && (
                <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-2.5">
                  <dt className="lr-label !tracking-wider">CEO style</dt>
                  <dd className="text-[var(--foreground)]">{ceoStyleLabel}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>

        {/* Executive Track Record & CEO Stats */}
        {showExecutiveCard && (
          <div className="lr-card lr-card-pad space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="lr-eyebrow">Executive record</p>
                <h2 className="lr-section-title mt-1">Executive track record &amp; CEO stats</h2>
              </div>
              {ceoStyleLabel && (
                <span className="text-xs text-[var(--muted)]">
                  Style: <strong className="text-[var(--foreground)]">{ceoStyleLabel}</strong>
                </span>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-4 space-y-1">
                <p className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                  Executive tier
                </p>
                <p className="text-lg font-bold tabular-nums text-[var(--gold)]">
                  L{primaryCeoLevel}
                  <span className="ml-2 text-xs font-normal text-[var(--muted)]">
                    cap {profitShareCapPct}% profit share
                  </span>
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {nextGate == null
                    ? "Maximum executive tier reached."
                    : nextGate.minTurns != null && nextGate.minRelMarginPp != null
                      ? `Next (L${nextGate.nextLevel}): ${nextGate.minTurns}t, +${nextGate.minRelMarginPp}pp vs peers${nextGate.minKpisMet ? `, ${nextGate.minKpisMet}+ KPIs` : ""}`
                      : `Next (L${nextGate.nextLevel}): grows with turns, peer margin, and KPIs.`}
                </p>
              </div>

              <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                  Operating effects
                </p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <dt className="text-[var(--muted)]">Overhead</dt>
                  <dd className="text-right font-mono tabular-nums text-foreground">
                    {activeOverheadDiscountPp > 0
                      ? `-${activeOverheadDiscountPp}pp`
                      : `Up to -${Math.min(100, (primaryCeoLevel - 1) * 10)}%`}
                  </dd>
                  <dt className="text-[var(--muted)]">Pricing speed</dt>
                  <dd className="text-right font-mono tabular-nums text-foreground">
                    {Math.round(activeComp.pricingStepScale * 100)}%
                  </dd>
                  <dt className="text-[var(--muted)]">Logistics</dt>
                  <dd className="text-right font-mono tabular-nums text-foreground">
                    {activeComp.logisticsHeadroomTarget > 0 ? "+1 slot ahead" : "Standard"}
                  </dd>
                  <dt className="text-[var(--muted)]">Cadence</dt>
                  <dd className="text-right font-mono tabular-nums text-foreground">
                    {activeComp.strategyCadenceDelta < 0
                      ? `${Math.abs(activeComp.strategyCadenceDelta)}t faster`
                      : activeComp.strategyCadenceDelta > 0
                        ? `+${activeComp.strategyCadenceDelta}t slower`
                        : "Standard"}
                  </dd>
                </dl>
              </div>

              <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                  Current mandate
                </p>
                {ledCorporation ? (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <dt className="text-[var(--muted)]">Alignment</dt>
                    <dd className="whitespace-nowrap text-right font-mono tabular-nums text-foreground">
                      {activeAlignment}/100 · {activeAlignEffects.band}
                    </dd>
                    <dt className="text-[var(--muted)]">Pay tier</dt>
                    <dd className="text-right capitalize text-foreground">{activeTier}</dd>
                    <dt className="text-[var(--muted)]">Daily pay</dt>
                    <dd className="text-right font-mono tabular-nums text-foreground">
                      {ledCorporation.ceoSalary != null
                        ? `${ledCorporation.ceoSalary.toLocaleString("en-US")}/d`
                        : "Unset"}
                    </dd>
                    <dt className="text-[var(--muted)]">Governance</dt>
                    <dd className="text-right font-mono text-foreground">
                      Grade {ledCorporation.governanceGrade ?? "C"}
                    </dd>
                  </dl>
                ) : (
                  <p className="text-xs text-[var(--muted)]">
                    Currently available for appointment as an NPP subsidiary CEO.
                  </p>
                )}
              </div>
            </div>

            {trackRows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--card-border)] text-left text-[var(--muted)]">
                      <th className="py-2 pr-3 font-medium">Industry lane</th>
                      <th className="py-2 px-3 text-right font-medium">Level</th>
                      <th className="py-2 px-3 text-right font-medium">Turns</th>
                      <th className="py-2 px-3 text-right font-medium">Vs peers</th>
                      <th className="py-2 pl-3 text-right font-medium">Mandate KPIs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--card-border)]/70">
                    {trackRows.map((row) => (
                      <tr key={row.lane}>
                        <td className="py-2 pr-3 capitalize text-foreground">
                          {row.lane.replace(/_/g, " ")}
                          {ledCorporation?.lane === row.lane && (
                            <span className="ml-2 text-[var(--muted)]">(active)</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--gold)]">
                          L{row.level}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--foreground)]">
                          {row.turns.toLocaleString("en-US")}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums ${
                            row.relMarginPp >= 0 ? "text-[var(--success)]" : "text-[var(--error)]"
                          }`}
                        >
                          {row.relMarginPp >= 0 ? `+${row.relMarginPp}` : row.relMarginPp}pp
                        </td>
                        <td className="py-2 pl-3 text-right font-mono tabular-nums text-[var(--foreground)]">
                          {row.kpisMet} met · {row.kpisMissed} missed
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Economic Data */}
        <section className="lr-card lr-card-pad">
          <p className="lr-eyebrow">Finances and capacity</p>
          <h2 className="lr-section-title mt-1">Economic data</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-4">
              <p className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1">
                Campaign funds
              </p>
              <p className="lr-stat-value mt-1 text-[var(--success)]">{campaignFundsDisplay}</p>
            </div>

            <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-4">
              <p className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1">
                Donor base level
              </p>
              <p className="text-lg font-bold tabular-nums">
                {donorBaseLevel} / {NPP_MAX_DONOR_BASE_LEVEL}
              </p>
            </div>

            <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-4">
              <p className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-2">
                Action points
              </p>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-lg font-bold tabular-nums">{actionPoints}</span>
                <span className="text-xs text-[var(--muted)]">/ 100</span>
              </div>
              <StatMeter value={actionPoints} max={100} fillClass="bg-[var(--gold)]" />
            </div>
          </div>
        </section>

        {/* Personality Traits */}
        <section className="lr-card lr-card-pad">
          <p className="lr-eyebrow">Character</p>
          <h2 className="lr-section-title mt-1">Personality traits</h2>
          <div className="mt-5 space-y-5">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm text-[var(--muted)]">Loyalty</span>
                <span className="font-bold tabular-nums">{loyalty} / 100</span>
              </div>
              <StatMeter value={loyalty} max={100} fillClass="bg-[var(--primary)]" />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm text-[var(--muted)]">Ambition</span>
                <span className="font-bold tabular-nums">{ambition} / 100</span>
              </div>
              <StatMeter value={ambition} max={100} fillClass="bg-[var(--secondary)]" />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm text-[var(--muted)]">Stubbornness</span>
                <span className="font-bold tabular-nums">{stubbornness} / 100</span>
              </div>
              <StatMeter value={stubbornness} max={100} fillClass="bg-[var(--warning)]" />
            </div>
          </div>
        </section>

        {/* Policy Positions */}
        <section className="lr-card lr-card-pad">
          <p className="lr-eyebrow">Platform</p>
          <h2 className="lr-section-title mt-1">Policy positions</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-4">
              <PolicyDisplay label="Economic" axis="economic" value={npp.policies?.economic ?? 0} />
            </div>
            <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-4">
              <PolicyDisplay label="Social" axis="social" value={npp.policies?.social ?? 0} />
            </div>
          </div>
        </section>

        {/* Footer note */}
        <div className="lr-card px-5 py-3 text-center">
          <p className="text-xs text-[var(--muted)]">
            {isTerena
              ? "Non-player politician · autonomous figure in the Republic of Terena"
              : "AI-controlled non-player politician"}
          </p>
        </div>

        <div>
          <Link href={directoryHref} className="lr-link text-sm font-medium">
            ← Back to politicians
          </Link>
        </div>
      </main>
    </div>
  );
}
