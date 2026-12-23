import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { getGameState } from "@/lib/gameState";
import { isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { readTerenaAssemblyOffice } from "@/lib/countries/ter/legislature/officeRead";
import { ASSEMBLY_NAV, SectionNav } from "@/components/lorsain/SectionNav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("My Assembly office"),
  description:
    "Your National Assembly mandate, leadership offices, committees and open delegation contests.",
};

export default async function AssemblyOfficePage() {
  const db = await getDb();
  const [user, gameState] = await Promise.all([
    getAuthUserWithCharacter().catch(() => null),
    getGameState(db),
  ]);
  const character = user?.character ?? null;
  const isTerena = Boolean(character && isTerenaCountryId(character.countryId));
  const model = await readTerenaAssemblyOffice(db, {
    currentTurn: gameState?.currentTurn ?? 0,
    viewerCharacterId: isTerena && character ? character._id : null,
    characterName: character?.name ?? null,
  });

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={ASSEMBLY_NAV} label="Assembly sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">National Assembly · Member workspace</p>
              <h1 className="lr-title mt-1">My Assembly office</h1>
              <p className="lr-lede mt-2">
                Your mandate, leadership offices and committee service, with the actions open to
                you.
              </p>
              <p className="mt-2 text-xs text-[var(--lr-muted)]">
                Current turn {model.currentTurn}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/assembly/leadership/elections" className="lr-btn lr-btn-sm">
                Leadership elections
              </Link>
              <Link href="/assembly/committees" className="lr-btn lr-btn-sm">
                Committees
              </Link>
              <Link href="/assembly/ballot" className="lr-btn lr-btn-sm">
                Assembly ballot
              </Link>
            </div>
          </div>
        </header>

        {!model.signedIn ? (
          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title">Sign in to open your office</h2>
            <p className="mt-2 text-sm text-[var(--lr-muted)]">
              A Terenan character who wins a National Assembly seat can serve on committees, vote in
              delegation leadership contests and stand for Floor Leader or Whip.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/login" className="lr-btn lr-btn-sm lr-btn-primary">
                Sign in
              </Link>
              <Link href="/assembly/ballot" className="lr-btn lr-btn-sm">
                View the Assembly ballot
              </Link>
            </div>
          </section>
        ) : !model.seated ? (
          <section className="lr-card lr-card-pad">
            <h2 className="lr-section-title">No Assembly mandate</h2>
            <p className="mt-2 text-sm text-[var(--lr-muted)]">
              {model.characterName ?? "Your character"} is not seated in the National Assembly.
              Seats are elected by single transferable vote across Terena&apos;s 48 constituencies.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/assembly/ballot" className="lr-btn lr-btn-sm lr-btn-primary">
                Open the ballot
              </Link>
              <Link href="/elections" className="lr-btn lr-btn-sm">
                Find a contest
              </Link>
              <Link href="/assembly/committees" className="lr-btn lr-btn-sm">
                Committee records
              </Link>
            </div>
          </section>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Mandate</h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="lr-kv">
                  <dt>Member</dt>
                  <dd className="font-medium">{model.characterName ?? "Character"}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Party</dt>
                  <dd className="flex items-center justify-end gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ background: model.partyColor ?? "#777777" }}
                    />
                    {model.partyName ?? "Independent"}
                  </dd>
                </div>
                <div className="lr-kv">
                  <dt>Assembly office</dt>
                  <dd>{model.speaker ? "Speaker of the National Assembly" : "Member"}</dd>
                </div>
              </dl>
              {model.offices.length > 0 ? (
                <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
                  <h3 className="text-sm font-semibold">Delegation offices</h3>
                  <ul className="mt-2 space-y-1 text-sm">
                    {model.offices.map((office) => (
                      <li key={`${office.partyName}-${office.officeLabel}`}>
                        {office.officeLabel} · {office.partyName}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            <section className="lr-card lr-card-pad">
              <div className="flex items-center justify-between gap-2">
                <h2 className="lr-section-title">Committees</h2>
                <Link href="/assembly/committees" className="lr-link text-sm">
                  Open directory
                </Link>
              </div>
              {model.committees.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--lr-muted)]">
                  You do not serve on a committee. Committee seats are allocated by party and
                  appointed by each party&apos;s Floor Leader.
                </p>
              ) : (
                <ul className="mt-2 space-y-2 text-sm">
                  {model.committees.map((committee) => (
                    <li key={committee.id} className="flex items-center justify-between gap-2">
                      <span>{committee.name}</span>
                      <span className="lr-status">{committee.isChair ? "Chair" : "Member"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="lr-card lr-card-pad lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="lr-section-title">Open delegation contests</h2>
                <Link href="/assembly/leadership/elections" className="lr-link text-sm">
                  All leadership elections
                </Link>
              </div>
              {model.openContests.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--lr-muted)]">
                  Your party has no open Floor Leader or Whip contest.
                </p>
              ) : (
                <ul className="mt-2 space-y-2 text-sm">
                  {model.openContests.map((contest) => (
                    <li
                      key={contest.electionId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--lr-card-border)] px-3 py-2"
                    >
                      <span>
                        <span className="font-medium">{contest.officeLabel}</span> ·{" "}
                        {contest.partyName} ·{" "}
                        {contest.status === "nominating" ? "Nominations open" : "Voting open"}
                      </span>
                      <span className="lr-meta">
                        {contest.viewerIsCandidate
                          ? "You are a candidate"
                          : contest.viewerHasVoted
                            ? "Your ballot is recorded"
                            : "Action available"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
