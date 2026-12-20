import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import { getAuthUser } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { sitePageTitle } from "@/lib/siteBrand";
import { usersCollection } from "@/lib/db/repositories/users";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { statesCollection } from "@/lib/db/repositories/states";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { nppRelationshipsCollection } from "@/lib/db/repositories/nppRelationships";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { getOfficeLabel } from "@/lib/utils/officeTitle";
import { formatLorsain, formatLorsainNumber, formatLorsainPercent } from "@/lib/currency/lorsainCurrency";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("My dashboard"),
  description: "Your character, actions, political opportunities and commitments in the Republic of Terena.",
};

function statusLabel(status: string): string {
  if (status === "accepted") return "In force";
  if (status === "offered") return "Awaiting reply";
  if (status === "fulfilled") return "Fulfilled";
  if (status === "breached") return "Breached";
  if (status === "declined") return "Declined";
  return status.replaceAll("_", " ");
}

export default async function PlayerDashboardPage() {
  const auth = await getAuthUser();
  if (!auth) redirect("/login");
  const db = await getDb();
  const userDoc = await usersCollection(db).findOne({ _id: new ObjectId(auth.userId) });
  const character = await charactersCollection(db).findOne(
    userDoc?.activeCharacterId
      ? { _id: userDoc.activeCharacterId, userId: new ObjectId(auth.userId) }
      : { userId: new ObjectId(auth.userId) }
  );
  if (!character) redirect("/create-character");

  const partySeq = character.party ? Number.parseInt(character.party, 10) : NaN;
  const [homeState, party, gameState, relationshipRows] = await Promise.all([
    statesCollection(db).findOne({ _id: character.homeState }),
    Number.isFinite(partySeq)
      ? politicalPartiesCollection(db).findOne({ sequentialId: partySeq, countryId: character.countryId })
      : Promise.resolve(null),
    gameStateCollection(db).findOne({ _id: "current" }),
    nppRelationshipsCollection(db)
      .find({ characterId: character._id, "commitments.0": { $exists: true } })
      .limit(40)
      .toArray(),
  ]);

  const nppIds = relationshipRows.map((row) => row.nppId);
  const npps = nppIds.length
    ? await nppsCollection(db).find({ _id: { $in: nppIds } }, { projection: { name: 1, sequentialId: 1, party: 1 } }).toArray()
    : [];
  const nppById = new Map(npps.map((npp) => [npp._id.toString(), npp]));

  const commitments = relationshipRows
    .flatMap((row) =>
      (row.commitments ?? []).map((commitment) => ({
        ...commitment,
        npp: nppById.get(row.nppId.toString()) ?? null,
      }))
    )
    .filter((commitment) => commitment.status === "accepted" || commitment.status === "offered")
    .sort((a, b) => a.dueTurn - b.dueTurn)
    .slice(0, 8);

  const currentTurn = gameState?.currentTurn ?? 0;
  const officeLabel = getOfficeLabel(character.currentOffice, character.countryId) ?? null;
  const partyLabel = party?.name ?? (character.party && character.party !== "independent" ? `Party ${character.party}` : "Independent");
  const homeLabel = homeState?.name ?? character.homeState;
  const cashOnHand = character.cashOnHand ?? character.funds ?? 0;

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-banner lr-banner-pad">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="lr-eyebrow">Citizen dashboard · Turn {currentTurn}{gameState?.currentYear ? ` · ${gameState.currentYear}` : ""}</p>
              <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.3rem] font-semibold leading-tight text-[#f4f7fb] md:text-[3rem]">
                {character.name}
              </h1>
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#c5d0e0]">
                <span className="inline-flex items-center gap-2">
                  {party?.color ? <span className="h-2 w-2 rounded-full" style={{ background: party.color }} /> : null}
                  {partyLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span>{homeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{officeLabel ?? "Private citizen"}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={`/character/${character.sequentialId ?? character._id.toString()}`} className="lr-btn lr-btn-sm">Public profile</Link>
              <Link href="/profile" className="lr-btn lr-btn-sm">Full profile &amp; finances</Link>
            </div>
          </div>
        </header>

        <div className="lr-grid lr-grid-4 mt-5">
          <div className="lr-stat">
            <p className="lr-label">Actions available</p>
            <p className="lr-stat-value mt-1.5 !text-[#c9a227]">{character.actions ?? 0}</p>
            <p className="mt-1.5 text-xs text-[var(--muted)]">Spend actions on campaigning, organising and legislation.</p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">Political influence</p>
            <p className="lr-stat-value mt-1.5">{formatLorsainPercent(character.politicalInfluence ?? 0, 0)}</p>
            <p className="mt-1.5 text-xs text-[var(--muted)]">State-level standing in {homeLabel}.</p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">National influence</p>
            <p className="lr-stat-value mt-1.5">{formatLorsainPercent(character.nationalInfluence ?? 0, 0)}</p>
            <p className="mt-1.5 text-xs text-[var(--muted)]">Favorability {formatLorsainPercent(character.favorability ?? 50, 0)}</p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">Cash on hand</p>
            <p className="lr-stat-value mt-1.5">{formatLorsain(cashOnHand)}</p>
            <p className="mt-1.5 text-xs text-[var(--muted)]">Personal liquid wealth in Terenan marks.</p>
          </div>
        </div>

        <div className="lr-split mt-5">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="lr-eyebrow">Available actions</p>
                  <h2 className="lr-section-title mt-1">Your political opportunities</h2>
                </div>
              </div>
              <div className="lr-grid lr-grid-2 mt-4">
                <Link href="/campaign-manager" className="rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] p-4 transition-colors hover:border-[#6f9bc9]">
                  <p className="font-[family-name:var(--font-fraunces)] text-lg font-semibold">Campaign and elections</p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                    Declare candidacies, run for the Assembly or Presidency and manage your campaign.
                  </p>
                  <span className="lr-link mt-3 inline-block text-xs font-semibold">Open campaign manager →</span>
                </Link>
                <Link href={party ? `/country/ter/parties/${party.sequentialId}` : "/parties"} className="rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] p-4 transition-colors hover:border-[#6f9bc9]">
                  <p className="font-[family-name:var(--font-fraunces)] text-lg font-semibold">
                    {party ? `${party.name} headquarters` : "Join a political party"}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                    Organise your party, build regional support and compete for party leadership.
                  </p>
                  <span className="lr-link mt-3 inline-block text-xs font-semibold">
                    {party ? "Open party headquarters →" : "Browse parties →"}
                  </span>
                </Link>
                <Link href="/assembly" className="rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] p-4 transition-colors hover:border-[#6f9bc9]">
                  <p className="font-[family-name:var(--font-fraunces)] text-lg font-semibold">The National Assembly</p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                    Follow legislation, review the voting record and take part in parliamentary business.
                  </p>
                  <span className="lr-link mt-3 inline-block text-xs font-semibold">Open the chamber →</span>
                </Link>
                <Link href="/chronicle" className="rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] p-4 transition-colors hover:border-[#6f9bc9]">
                  <p className="font-[family-name:var(--font-fraunces)] text-lg font-semibold">The Terena Chronicle</p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                    Read national news, file a dispatch and respond to the politics of the day.
                  </p>
                  <span className="lr-link mt-3 inline-block text-xs font-semibold">Read the Chronicle →</span>
                </Link>
              </div>
            </section>

            <section className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="lr-eyebrow">Your commitments</p>
                  <h2 className="lr-section-title mt-1">Political obligations in force</h2>
                </div>
                <Link href="/country/ter/politicians" className="lr-link text-xs font-semibold">Find politicians →</Link>
              </div>
              {commitments.length === 0 ? (
                <div className="lr-empty mt-4">
                  You have no active political commitments. Meet politicians through their profiles and the
                  National Assembly to negotiate support, offices and legislative agreements.
                </div>
              ) : (
                <div className="mt-4 divide-y divide-[var(--card-border)]">
                  {commitments.map((commitment) => (
                    <div key={commitment.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{commitment.terms}</p>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">
                          {commitment.npp ? (
                            <Link href={`/politician/${commitment.npp.sequentialId ?? commitment.nppId}`} className="lr-link font-semibold">
                              {commitment.npp.name}
                            </Link>
                          ) : (
                            "Politician"
                          )}
                          {" "}· {commitment.kind.replaceAll("_", " ")} · due turn {commitment.dueTurn}
                        </p>
                      </div>
                      <span className={`lr-pill shrink-0 ${commitment.status === "accepted" ? "lr-pill-gold" : ""}`}>
                        {statusLabel(commitment.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Your character</p>
              <h2 className="lr-section-title mt-1 !text-[1.2rem]">At a glance</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Party</dt><dd className="text-right font-semibold">{partyLabel}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Home province</dt><dd className="text-right font-semibold">{homeLabel}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Current office</dt><dd className="text-right font-semibold">{officeLabel ?? "None"}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Favorability</dt><dd className="text-right font-semibold">{formatLorsainPercent(character.favorability ?? 50, 0)}</dd></div>
              </dl>
              {character.policies ? (
                <div className="mt-4 border-t border-[var(--card-border)] pt-4">
                  <p className="lr-label">Ideology</p>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    Economic {formatLorsainNumber(character.policies.economic ?? 0, 2)} · Social {formatLorsainNumber(character.policies.social ?? 0, 2)}
                  </p>
                </div>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/profile" className="lr-btn lr-btn-steel lr-btn-sm">Profile</Link>
                <Link href="/portfolio" className="lr-btn lr-btn-sm">Portfolio</Link>
              </div>
            </section>

            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">The Republic</p>
              <h2 className="lr-section-title mt-1 !text-[1.2rem]">Around Terena</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/atlas" className="lr-btn lr-btn-sm">National atlas</Link>
                <Link href="/government" className="lr-btn lr-btn-sm">Government</Link>
                <Link href="/constitution" className="lr-btn lr-btn-sm">Constitution</Link>
                <Link href="/economy" className="lr-btn lr-btn-sm">Economy</Link>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
