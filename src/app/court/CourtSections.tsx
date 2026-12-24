"use client";

import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { justiceNomineePartyLabel, justicePartyLabel } from "@/lib/countries/ter/judicialDisplay";
import type {
  CourtCase,
  CourtHistoryEntry,
  CourtNomination,
  CourtPost,
  CourtSeat,
} from "./courtTypes";

export function courtLabel(value: string): string {
  return value.replaceAll("_", " ");
}

function vacancyText(reason: string | null): string {
  if (!reason) return "Awaiting a presidential nomination and Assembly confirmation.";
  const text = reason.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function CourtBench({ seats }: { seats: CourtSeat[] }) {
  return (
    <div className="lr-table-wrap mt-4">
      <table className="lr-table">
        <thead>
          <tr>
            <th scope="col">Seat</th>
            <th scope="col">Justice</th>
            <th scope="col">Affiliation</th>
            <th scope="col">Appointed</th>
            <th scope="col">Term ends</th>
          </tr>
        </thead>
        <tbody>
          {seats.map((seat) => (
            <tr key={seat.seatIndex}>
              <th scope="row">
                <span className="block font-medium">Seat {seat.seatIndex + 1}</span>
                {seat.chief ? (
                  <span className="lr-status lr-status-accent mt-1">Chief Justice</span>
                ) : null}
              </th>
              <td>
                {seat.occupied ? (
                  <span className="flex items-center gap-2.5">
                    <Avatar
                      url={seat.holderAvatarUrl}
                      name={seat.holderName ?? "Justice"}
                      alt={`Portrait of ${seat.holderName ?? "Justice"}`}
                      size="h-9 w-9"
                    />
                    <span className="font-medium">{seat.holderName}</span>
                  </span>
                ) : (
                  <>
                    <span className="block font-medium text-[var(--lr-muted)]">Vacant</span>
                    <span className="mt-0.5 block max-w-64 text-xs text-[var(--lr-muted)]">
                      {vacancyText(seat.vacancyReason)}
                    </span>
                  </>
                )}
              </td>
              <td>{seat.occupied ? justicePartyLabel(seat.party) : "Not seated"}</td>
              <td className="tabular-nums">
                {seat.occupied ? (seat.appointedDate ?? "Not recorded") : "Not applicable"}
              </td>
              <td className="tabular-nums">
                {seat.occupied ? (seat.termEnds ?? "Not recorded") : "Not applicable"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CourtConfirmations({
  nominations,
  requiredSeats,
  busy,
  onPost,
}: {
  nominations: CourtNomination[];
  requiredSeats: number;
  busy: string | null;
  onPost: CourtPost;
}) {
  return (
    <section className="lr-card lr-card-pad" aria-labelledby="confirmations-heading">
      <div className="lr-row">
        <div>
          <h2 id="confirmations-heading" className="lr-section-title">
            Pending confirmations
          </h2>
          <p className="lr-meta mt-1">
            Confirmation requires {requiredSeats} Assembly seats. Members cast one ballot for each
            nomination.
          </p>
        </div>
        <span className="lr-status shrink-0">{nominations.length} pending</span>
      </div>
      {nominations.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--lr-muted)]">
          No nomination is awaiting Assembly confirmation.
        </p>
      ) : (
        <div className="mt-4 grid gap-4">
          {nominations.map((nomination) => {
            const forSeats = Object.values(nomination.ballots)
              .filter((ballot) => ballot.vote === "for")
              .reduce((sum, ballot) => sum + ballot.seats, 0);
            const againstSeats = Object.values(nomination.ballots)
              .filter((ballot) => ballot.vote === "against")
              .reduce((sum, ballot) => sum + ballot.seats, 0);
            const abstainSeats = Object.values(nomination.ballots)
              .filter((ballot) => ballot.vote === "abstain")
              .reduce((sum, ballot) => sum + ballot.seats, 0);
            const counted = forSeats + againstSeats + abstainSeats;
            const progress = Math.max(
              0,
              Math.min(100, counted > 0 ? (forSeats / counted) * 100 : 0)
            );
            return (
              <article
                key={nomination.id}
                className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Avatar
                      url={nomination.nomineeAvatarUrl}
                      name={nomination.nomineeName}
                      alt={`Portrait of ${nomination.nomineeName}`}
                      size="h-10 w-10"
                    />
                    <div>
                      <p className="lr-label">
                        Seat {nomination.seatIndex + 1} · confirmation closes{" "}
                        {nomination.closesDate}
                      </p>
                      <h3 className="mt-1 text-lg font-semibold">{nomination.nomineeName}</h3>
                      <p className="mt-0.5 text-sm text-[var(--lr-muted)]">
                        {justiceNomineePartyLabel(nomination.party)}
                      </p>
                    </div>
                  </div>
                  <span className="lr-status shrink-0">{courtLabel(nomination.status)}</span>
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-[var(--lr-muted)]">For</dt>
                    <dd className="text-xl font-semibold tabular-nums">{forSeats}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--lr-muted)]">Against</dt>
                    <dd className="text-xl font-semibold tabular-nums">{againstSeats}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--lr-muted)]">Required</dt>
                    <dd className="text-xl font-semibold tabular-nums">{requiredSeats}</dd>
                  </div>
                </dl>
                <div
                  className="lr-bar-track mt-2"
                  role="img"
                  aria-label={`${forSeats} seats for, ${againstSeats} against, ${abstainSeats} abstaining`}
                >
                  <div className="lr-bar-fill" style={{ width: `${progress}%` }} />
                </div>
                <p className="lr-meta mt-1.5 text-xs">
                  {counted} of {requiredSeats} required seats recorded · Abstaining {abstainSeats}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(
                    [
                      ["for", "Vote for"],
                      ["against", "Vote against"],
                      ["abstain", "Abstain"],
                    ] as const
                  ).map(([vote, text]) => (
                    <button
                      key={vote}
                      type="button"
                      className="lr-btn lr-btn-sm"
                      disabled={busy !== null}
                      onClick={() =>
                        void onPost(
                          `confirm-${nomination.id}-${vote}`,
                          { action: "confirmation_vote", nominationId: nomination.id, vote },
                          "Your confirmation ballot was recorded."
                        )
                      }
                    >
                      {text}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="lr-btn lr-btn-sm lr-btn-primary"
                    disabled={busy !== null}
                    onClick={() =>
                      void onPost(
                        `resolve-${nomination.id}`,
                        { action: "resolve_confirmation", nominationId: nomination.id },
                        "The confirmation ballot was resolved."
                      )
                    }
                  >
                    Resolve at close
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function CourtFactsCard({
  seatCount,
  seated,
  vacancies,
  requiredSeats,
  openCases,
  caseCount,
}: {
  seatCount: number;
  seated: number;
  vacancies: number;
  requiredSeats: number;
  openCases: number;
  caseCount: number;
}) {
  return (
    <section className="lr-card lr-card-pad" aria-labelledby="court-facts-heading">
      <h2 id="court-facts-heading" className="lr-section-title">
        Court at a glance
      </h2>
      <dl className="mt-3 text-sm">
        <div className="lr-kv">
          <dt>Seats on the Court</dt>
          <dd>{seatCount}</dd>
        </div>
        <div className="lr-kv">
          <dt>Justices seated</dt>
          <dd>{seated}</dd>
        </div>
        <div className="lr-kv">
          <dt>Vacancies</dt>
          <dd>{vacancies}</dd>
        </div>
        <div className="lr-kv">
          <dt>Confirmation threshold</dt>
          <dd>{requiredSeats} Assembly seats</dd>
        </div>
        <div className="lr-kv">
          <dt>Open cases</dt>
          <dd>{openCases}</dd>
        </div>
        <div className="lr-kv">
          <dt>Cases on record</dt>
          <dd>{caseCount}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-[var(--lr-muted)]">
        Justices serve one non-renewable term. They hear constitutional review, competence disputes,
        emergency review and impeachment cases under the Constitution.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/constitution" className="lr-btn lr-btn-sm">
          Constitution
        </Link>
        <Link href="/assembly/accountability" className="lr-btn lr-btn-sm">
          Accountability
        </Link>
      </div>
    </section>
  );
}

export function CourtCases({
  cases,
  signedIn,
  busy,
  onPost,
}: {
  cases: CourtCase[];
  signedIn: boolean;
  busy: string | null;
  onPost: CourtPost;
}) {
  return (
    <section className="lr-card lr-card-pad" aria-labelledby="docket-heading">
      <div className="lr-row">
        <div>
          <h2 id="docket-heading" className="lr-section-title">
            Docket
          </h2>
          <p className="lr-meta mt-1">
            Open and decided constitutional cases. Seated NPC Justices cast votes from the case
            record during the turn; the Court rules once every seated Justice has voted.
          </p>
        </div>
        <span className="lr-status shrink-0">{cases.length} cases</span>
      </div>
      {cases.length === 0 ? (
        <div className="lr-empty mt-4">No constitutional case has been filed.</div>
      ) : (
        <div className="mt-4 grid gap-4">
          {[...cases].reverse().map((legalCase) => {
            const votes = Object.values(legalCase.votes);
            const strike = votes.filter((vote) => vote.vote === "strike").length;
            const uphold = votes.filter((vote) => vote.vote === "uphold").length;
            const recuse = votes.filter((vote) => vote.vote === "recuse").length;
            return (
              <article
                key={legalCase.id}
                className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="lr-label">
                      {courtLabel(legalCase.kind)} · {courtLabel(legalCase.ground)} ·{" "}
                      {courtLabel(legalCase.challengedType)}
                      {legalCase.challengedId ? ` ${legalCase.challengedId}` : ""}
                    </p>
                    <h3 className="mt-1 text-lg font-semibold">{legalCase.title}</h3>
                  </div>
                  <span className="lr-status shrink-0">{courtLabel(legalCase.status)}</span>
                </div>
                <p className="mt-2 text-sm">{legalCase.question}</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div>
                    <dt className="text-[var(--lr-muted)]">Filed by</dt>
                    <dd className="mt-0.5 font-medium">{legalCase.filedBy}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--lr-muted)]">Filed</dt>
                    <dd className="mt-0.5 font-medium tabular-nums">
                      Turn {legalCase.openedTurn} · {legalCase.openedDate}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--lr-muted)]">Votes</dt>
                    <dd className="mt-0.5 font-medium tabular-nums">
                      Strike {strike} · Uphold {uphold} · Recuse {recuse}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--lr-muted)]">Ruling</dt>
                    <dd className="mt-0.5 font-medium">
                      {legalCase.outcome
                        ? `${courtLabel(legalCase.outcome.decision)} (${legalCase.outcome.binding ? "binding" : "advisory"})`
                        : "Pending"}
                    </dd>
                  </div>
                </dl>
                {legalCase.outcome?.reason ? (
                  <p className="mt-2 text-sm">{legalCase.outcome.reason}</p>
                ) : null}
                {legalCase.status === "open" && signedIn ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(
                      [
                        ["strike", "Vote to strike"],
                        ["uphold", "Vote to uphold"],
                        ["recuse", "Recuse"],
                      ] as const
                    ).map(([vote, text]) => (
                      <button
                        key={vote}
                        type="button"
                        className="lr-btn lr-btn-sm"
                        disabled={busy !== null}
                        onClick={() =>
                          void onPost(
                            `case-vote-${legalCase.id}-${vote}`,
                            { action: "case_vote", caseId: legalCase.id, vote },
                            "Your judicial vote was recorded."
                          )
                        }
                      >
                        {text}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="lr-btn lr-btn-sm lr-btn-primary"
                      disabled={busy !== null}
                      onClick={() =>
                        void onPost(
                          `case-decide-${legalCase.id}`,
                          { action: "decide_case", caseId: legalCase.id },
                          "The Court delivered its ruling."
                        )
                      }
                    >
                      Deliver ruling
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function CourtHistory({ history }: { history: CourtHistoryEntry[] }) {
  return (
    <section className="lr-card lr-card-pad mt-5" aria-labelledby="history-heading">
      <div className="lr-row">
        <div>
          <h2 id="history-heading" className="lr-section-title">
            Court history
          </h2>
          <p className="lr-meta mt-1">
            Appointments, confirmations and rulings recorded by the Court.
          </p>
        </div>
        <span className="lr-status shrink-0">{history.length} entries</span>
      </div>
      {history.length === 0 ? (
        <div className="lr-empty mt-4">The Court has no recorded history yet.</div>
      ) : (
        <div className="lr-table-wrap mt-4">
          <table className="lr-table">
            <thead>
              <tr>
                <th scope="col">Turn</th>
                <th scope="col">Date</th>
                <th scope="col">Event</th>
                <th scope="col">Seat</th>
                <th scope="col">Summary</th>
              </tr>
            </thead>
            <tbody>
              {[...history].reverse().map((entry) => (
                <tr key={entry.id}>
                  <td className="tabular-nums">{entry.turn}</td>
                  <td className="whitespace-nowrap tabular-nums">{entry.date}</td>
                  <td>{courtLabel(entry.kind)}</td>
                  <td className="tabular-nums">
                    {entry.seatIndex != null ? entry.seatIndex + 1 : "Not applicable"}
                  </td>
                  <td>{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
