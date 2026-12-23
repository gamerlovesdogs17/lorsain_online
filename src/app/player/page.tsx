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
import { electionsCollection } from "@/lib/db/repositories/elections";
import { getNewsFeed } from "@/lib/news/queries/newsQueries";
import { loadTerenaCareerOpportunities } from "@/lib/countries/ter/politics/career";
import { isOnboardingDismissed, loadOnboardingChecklist } from "@/lib/onboarding/checklist";
import { isWithinOnboardingWindow } from "@/lib/onboarding/stepStamps";
import { GettingStartedCard } from "@/components/onboarding/GettingStartedCard";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import { getOfficeLabel } from "@/lib/utils/officeTitle";
import {
  formatLorsain,
  formatLorsainNumber,
  formatLorsainPercent,
} from "@/lib/currency/lorsainCurrency";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("My character"),
  description:
    "Your character, available actions, resources, current office, commitments, recent activity and upcoming contests in the Republic of Terena.",
};

function statusLabel(status: string): string {
  if (status === "accepted") return "In force";
  if (status === "offered") return "Awaiting reply";
  if (status === "fulfilled") return "Fulfilled";
  if (status === "breached") return "Breached";
  if (status === "declined") return "Declined";
  if (status === "withdrawn") return "Withdrawn";
  return status.replaceAll("_", " ");
}

const COMMITMENT_KIND_LABELS: Record<string, string> = {
  meeting_followup: "Meeting follow-up",
  policy_consultation: "Policy consultation",
  campaign_support: "Campaign support",
  constituency_service: "District service",
  leadership_support: "Leadership support",
  legislative_support: "Legislative support",
  party_organizing: "Party organizing",
  constituency_activity: "District activity",
};

function contestLabel(type: string): string {
  const clean = type.replaceAll("_", " ");
  return clean.charAt(0).toUpperCase() + clean.slice(1);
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
  const [homeState, party, gameState, relationshipRows, articleFeed, contests] = await Promise.all([
    statesCollection(db).findOne({ _id: character.homeState }),
    Number.isFinite(partySeq)
      ? politicalPartiesCollection(db).findOne({
          sequentialId: partySeq,
          countryId: character.countryId,
        })
      : Promise.resolve(null),
    gameStateCollection(db).findOne(
      { _id: "current" },
      {
        projection: {
          currentTurn: 1,
          currentYear: 1,
          isActive: 1,
          startingYear: 1,
          preIterationTurns: 1,
          preIteration: 1,
        },
      }
    ),
    nppRelationshipsCollection(db)
      .find({ characterId: character._id, "commitments.0": { $exists: true } })
      .limit(40)
      .toArray(),
    getNewsFeed(db, {
      limit: 5,
      offset: 0,
      authorId: character._id.toString(),
      feed: "article",
      userId: auth.userId,
    }).catch(() => null),
    electionsCollection(db)
      .find({ countryId: "TER" })
      .sort({ endTurn: 1 })
      .limit(12)
      .toArray()
      .catch(() => null),
  ]);

  const careerOpportunities = await loadTerenaCareerOpportunities(db, character).catch(() => []);
  const onboardingChecklist =
    !isOnboardingDismissed(character) &&
    character.onboarding?.rewardGrantedAt === undefined &&
    isWithinOnboardingWindow(character)
      ? await loadOnboardingChecklist(db, character).catch(() => null)
      : null;
  const gettingStarted =
    onboardingChecklist && !onboardingChecklist.allComplete ? onboardingChecklist : null;

  const nppIds = relationshipRows.map((row) => row.nppId);
  const npps = nppIds.length
    ? await nppsCollection(db)
        .find({ _id: { $in: nppIds } }, { projection: { name: 1, sequentialId: 1, party: 1 } })
        .toArray()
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

  const currentTurn = gameState?.currentTurn ?? null;
  const calendar = gameState ? fictionalMonthYear(gameState) : null;
  const officeLabel = getOfficeLabel(character.currentOffice, character.countryId) ?? null;
  const partyLabel =
    party?.name ??
    (character.party && character.party !== "independent"
      ? `Party ${character.party}`
      : "Independent");
  const homeLabel = homeState?.name ?? character.homeState;
  const campaignFunds = character.currencyBalances?.campaign ?? character.funds ?? null;
  const personalCash = character.currencyBalances?.personal?.TRN ?? character.cashOnHand ?? null;
  const actionsAvailable = character.actions ?? 0;

  const upcoming = (contests ?? [])
    .filter(
      (contest) =>
        !["resolved", "completed", "cancelled"].includes(String(contest.status).toLowerCase())
    )
    .slice(0, 5);
  const recentArticles = articleFeed?.posts ?? [];

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">
                My character
                {calendar ? ` · ${calendar.label}` : ""}
                {currentTurn != null ? ` · Turn ${currentTurn}` : ""}
                {gameState ? ` · ${gameState.isActive ? "In session" : "Paused"}` : ""}
              </p>
              <h1 className="lr-title mt-1">{character.name}</h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--lr-muted)]">
                <span className="inline-flex items-center gap-2">
                  {party?.color ? (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ background: party.color }}
                    />
                  ) : null}
                  {partyLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span>{homeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{officeLabel ?? "Private citizen"}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/actions" className="lr-btn lr-btn-primary">
                Take action
              </Link>
              <Link
                href={`/character/${character.sequentialId ?? character._id.toString()}`}
                className="lr-btn"
              >
                Public profile
              </Link>
              <Link href="/settings?section=profile" className="lr-btn">
                Customize profile
              </Link>
              <Link href="/profile" className="lr-btn">
                Profile and finances
              </Link>
            </div>
          </div>
        </header>

        {gettingStarted ? (
          <div className="mt-5">
            <GettingStartedCard
              steps={gettingStarted.steps}
              completedCount={gettingStarted.completedCount}
              total={gettingStarted.total}
            />
          </div>
        ) : null}

        <div className="lr-grid lr-grid-4">
          <div className="lr-stat">
            <p className="lr-label">Actions available</p>
            <p className="lr-stat-value mt-1.5">{actionsAvailable}</p>
            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">
              {actionsAvailable > 0
                ? "Spend actions on campaign operations, organising and legislation."
                : "No actions remain until the next turn."}
            </p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">Campaign funds</p>
            <p className="lr-stat-value mt-1.5">{formatLorsain(campaignFunds)}</p>
            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">Political campaign account.</p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">Personal cash</p>
            <p className="lr-stat-value mt-1.5">{formatLorsain(personalCash)}</p>
            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">
              Personal liquid funds available to donate.
            </p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">Political influence</p>
            <p className="lr-stat-value mt-1.5">
              {formatLorsainPercent(character.politicalInfluence ?? 0, 0)}
            </p>
            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">
              National {formatLorsainPercent(character.nationalInfluence ?? 0, 0)} · favorability{" "}
              {formatLorsainPercent(character.favorability ?? 50, 0)}
            </p>
          </div>
        </div>

        <div className="lr-split mt-5">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <div>
                  <h2 className="lr-section-title">What you can do now</h2>
                  <p className="lr-meta mt-1">Actions and institutions open to your character.</p>
                </div>
              </div>
              <ul className="mt-3 divide-y divide-[var(--lr-divider)]">
                {[
                  {
                    href: "/actions/suggestions",
                    label: "Suggested actions",
                    detail: "Personalized next steps and the actions you can afford right now",
                  },
                  {
                    href: "/actions",
                    label: "Actions",
                    detail:
                      actionsAvailable > 0
                        ? `${actionsAvailable} available · campaign, organise, fundraise, polls`
                        : "View eligibility, costs and requirements",
                  },
                  {
                    href: "/campaign-manager",
                    label: "Campaign and elections",
                    detail: "Declare candidacies, run for office and manage your campaign",
                  },
                  {
                    href: party ? `/country/ter/parties/${party.sequentialId}` : "/parties",
                    label: party ? `${party.name} headquarters` : "Join a political party",
                    detail: party
                      ? "Party leadership, membership, regions and finances"
                      : "Browse parties and choose one to join",
                  },
                  {
                    href: "/assembly",
                    label: "The National Assembly",
                    detail: "Current membership, legislation, leadership and voting record",
                  },
                  {
                    href: "/country/ter/politicians",
                    label: "Political directory",
                    detail: "Meet Assembly members and NPC politicians",
                  },
                ].map((item) => (
                  <li key={item.href} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      href={item.href}
                      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 hover:text-[var(--lr-accent-ink)]"
                    >
                      <span className="font-medium">{item.label}</span>
                      <span className="text-xs text-[var(--lr-muted)]">{item.detail}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            {careerOpportunities.length > 0 ? (
              <section className="lr-card lr-card-pad">
                <div className="lr-row">
                  <div>
                    <h2 className="lr-section-title">Political career opportunities</h2>
                    <p className="lr-meta mt-1">
                      Paths open from your current party, faction, office and eligibility. Each step
                      shows its cost, deadline and consequence.
                    </p>
                  </div>
                  <Link href="/factions" className="lr-link text-xs font-semibold">
                    Faction directory
                  </Link>
                </div>
                <div className="mt-3 divide-y divide-[var(--lr-divider)]">
                  {careerOpportunities.map((opportunity) => (
                    <div
                      key={opportunity.id}
                      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="font-medium">
                          {opportunity.title}
                          {opportunity.status === "waiting" ? (
                            <span className="ml-2 rounded-full border border-[var(--lr-card-border)] px-2 py-0.5 text-[11px] text-[var(--lr-muted)]">
                              Waiting
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-1 text-sm text-[var(--lr-muted)]">{opportunity.detail}</p>
                        <p className="mt-1 text-xs text-[var(--lr-muted)]">
                          Cost: {opportunity.cost}
                          {opportunity.deadline ? ` · Deadline: ${opportunity.deadline}` : ""}
                        </p>
                        <p className="mt-1 text-xs text-[var(--lr-muted)]">
                          Consequence: {opportunity.consequence}
                        </p>
                      </div>
                      <Link
                        href={opportunity.href}
                        className="lr-btn lr-btn-sm shrink-0 self-start"
                      >
                        {opportunity.actionLabel}
                      </Link>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <h2 className="lr-section-title">Active commitments</h2>
                <Link href="/country/ter/politicians" className="lr-link text-xs font-semibold">
                  Find politicians
                </Link>
              </div>
              {commitments.length === 0 ? (
                <div className="lr-empty mt-3">
                  You have no active political commitments. Meet politicians through their profiles
                  and the National Assembly to negotiate support, offices and legislative
                  agreements.
                </div>
              ) : (
                <div className="mt-2 divide-y divide-[var(--lr-divider)]">
                  {commitments.map((commitment) => (
                    <div
                      key={commitment.id}
                      className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{commitment.terms}</p>
                        <p className="mt-0.5 text-xs text-[var(--lr-muted)]">
                          {commitment.npp ? (
                            <Link
                              href={`/politicians/npp/${commitment.npp.sequentialId ?? commitment.nppId}`}
                              className="lr-link font-semibold"
                            >
                              {commitment.npp.name}
                            </Link>
                          ) : (
                            "Politician"
                          )}{" "}
                          ·{" "}
                          {COMMITMENT_KIND_LABELS[commitment.kind] ??
                            commitment.kind.replaceAll("_", " ")}{" "}
                          · due turn {commitment.dueTurn}
                          {currentTurn != null ? (
                            <>
                              {" "}
                              ·{" "}
                              {commitment.dueTurn > currentTurn
                                ? `in ${commitment.dueTurn - currentTurn} turns`
                                : "due now"}
                            </>
                          ) : null}
                        </p>
                      </div>
                      <span
                        className={`lr-status shrink-0 ${
                          commitment.status === "accepted"
                            ? "lr-status-positive"
                            : "lr-status-warning"
                        }`}
                      >
                        {statusLabel(commitment.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <div>
                  <h2 className="lr-section-title">Recent political activity</h2>
                  <p className="lr-meta mt-1">Published dispatches and recent commitments</p>
                </div>
                <Link href="/chronicle" className="lr-link text-xs font-semibold">
                  The Chronicle
                </Link>
              </div>
              {recentArticles.length > 0 ? (
                <ul className="mt-2 divide-y divide-[var(--lr-divider)]">
                  {recentArticles.map((post) => (
                    <li key={post._id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        href={`/news/${post._id}`}
                        className="lr-article-title block text-[0.98rem] font-semibold leading-snug hover:text-[var(--lr-accent-ink)]"
                      >
                        {post.title ?? "Dispatch from Terena"}
                      </Link>
                      <p className="lr-meta mt-0.5">
                        {post.replyCount} replies ·{" "}
                        {(post.reactions.agree ?? 0) + (post.reactions.disagree ?? 0)} reactions
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="lr-empty mt-3">
                  You have not published a dispatch in the Chronicle yet.{" "}
                  <Link href="/news?tab=article" className="lr-link font-semibold">
                    File a dispatch
                  </Link>
                  .
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">At a glance</h2>
              <dl className="mt-2 text-sm">
                <div className="lr-kv">
                  <dt>Party</dt>
                  <dd>{partyLabel}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Home province</dt>
                  <dd>{homeLabel}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Current office</dt>
                  <dd>{officeLabel ?? "None"}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Favorability</dt>
                  <dd>{formatLorsainPercent(character.favorability ?? 50, 0)}</dd>
                </div>
              </dl>
              {character.policies ? (
                <p className="mt-3 border-t border-[var(--lr-divider)] pt-3 text-xs text-[var(--lr-muted)]">
                  Ideology: economic {formatLorsainNumber(character.policies.economic ?? 0, 2)} ·
                  social {formatLorsainNumber(character.policies.social ?? 0, 2)}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/portfolio" className="lr-btn lr-btn-sm">
                  Portfolio
                </Link>
                <Link href="/settings" className="lr-btn lr-btn-sm">
                  Settings
                </Link>
              </div>
            </section>

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <h2 className="lr-section-title">Upcoming contests</h2>
                <Link href="/elections" className="lr-link text-xs font-semibold">
                  All elections
                </Link>
              </div>
              {contests === null ? (
                <p className="lr-meta mt-2">Election records could not be read right now.</p>
              ) : upcoming.length === 0 ? (
                <p className="lr-meta mt-2">No upcoming contests are recorded in this world.</p>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--lr-divider)]">
                  {upcoming.map((contest) => (
                    <li key={contest._id.toString()} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        href={`/elections/${contest._id.toString()}`}
                        className="block text-sm font-medium hover:text-[var(--lr-accent-ink)]"
                      >
                        {contestLabel(contest.electionType)}
                        {contest.electionYear ? ` · ${contest.electionYear}` : ""}
                      </Link>
                      <p className="mt-0.5 text-xs text-[var(--lr-muted)]">
                        {String(contest.status).replaceAll("_", " ")}
                        {typeof contest.endTurn === "number"
                          ? ` · closes turn ${contest.endTurn}`
                          : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">The Republic</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/politics" className="lr-btn lr-btn-sm">
                  Politics
                </Link>
                <Link href="/economy" className="lr-btn lr-btn-sm">
                  Economy
                </Link>
                <Link href="/atlas" className="lr-btn lr-btn-sm">
                  Atlas
                </Link>
                <Link href="/constitution" className="lr-btn lr-btn-sm">
                  Constitution
                </Link>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
