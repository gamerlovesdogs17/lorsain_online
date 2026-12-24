"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { justiceNomineePartyLabel, justicePartyLabel } from "@/lib/countries/ter/judicialDisplay";
import { terenaJusticeConfirmationSeats } from "@/lib/countries/ter/rules/judiciary";

type Seat = {
  seatIndex: number;
  seatTitle: string;
  chief: boolean;
  occupied: boolean;
  holderName: string | null;
  holderIdentity: string | null;
  party: string | null;
  termEnds: string | null;
  appointedDate: string | null;
  legalPhilosophy: string | null;
  vacancyReason: string | null;
};

type Nomination = {
  id: string;
  seatIndex: number;
  nomineeName: string;
  party: string;
  status: string;
  openedTurn: number;
  openedDate: string;
  closesTurn: number;
  closesDate: string;
  ballots: Record<string, { vote: string; seats: number; castTurn: number }>;
};

type CourtCase = {
  id: string;
  title: string;
  kind: string;
  ground: string;
  challengedType: string;
  challengedId?: string;
  filedBy: string;
  question: string;
  status: string;
  openedTurn: number;
  openedDate: string;
  votes: Record<string, { justiceIdentity: string; vote: string; castTurn: number }>;
  outcome?: { decision: string; binding: boolean; reason: string };
  decision?: string;
  decidedTurn?: number;
  decidedDate?: string;
};

type HistoryEntry = {
  id: string;
  kind: string;
  summary: string;
  turn: number;
  date: string;
  seatIndex?: number;
};

type CourtReadModel = {
  seats: Seat[];
  vacancies: number;
  nominations: Nomination[];
  cases: CourtCase[];
  history: HistoryEntry[];
};

type Roles = { president: boolean; assembly: boolean; justice: boolean; citizen: boolean };

const label = (value: string) => value.replaceAll("_", " ");

function vacancyText(reason: string | null): string {
  if (!reason) return "Awaiting a presidential nomination and Assembly confirmation.";
  const text = reason.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function CourtClient({
  initialCourt,
  turn,
  date,
  signedIn,
  roles,
}: {
  initialCourt: CourtReadModel | null;
  turn: number;
  date: string;
  signedIn: boolean;
  roles: Roles;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"court" | "cases" | "history">("court");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [seatIndex, setSeatIndex] = useState(
    String(initialCourt?.seats.find((seat) => !seat.occupied)?.seatIndex ?? 0)
  );
  const [nomineeKind, setNomineeKind] = useState<"npp" | "player">("player");
  const [nomineeId, setNomineeId] = useState("");
  const [caseTitle, setCaseTitle] = useState("");
  const [caseKind, setCaseKind] = useState("constitutional_review");
  const [caseGround, setCaseGround] = useState("proportionality");
  const [challengedType, setChallengedType] = useState("bill");
  const [challengedId, setChallengedId] = useState("");
  const [question, setQuestion] = useState("");

  if (!initialCourt) {
    return (
      <div className="lr-page">
        <div className="lr-container py-10">
          <div className="lr-alert lr-alert-error">
            The Constitutional Court records could not be read.
          </div>
        </div>
      </div>
    );
  }
  const court = initialCourt;
  const seated = court.seats.filter((seat) => seat.occupied).length;
  const openCases = court.cases.filter((legalCase) => legalCase.status === "open").length;
  const requiredSeats = terenaJusticeConfirmationSeats();

  async function post(key: string, body: Record<string, unknown>, success: string) {
    setBusy(key);
    setNotice(null);
    try {
      const res = await fetch("/api/country/ter/court", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setNotice({ tone: "success", text: success });
      router.refresh();
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "The institutional action failed.",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="lr-page">
      <div className="lr-container py-8">
        <InstitutionalHeader
          kicker="Republic of Terena · Judiciary"
          title="Constitutional Court"
          lede="Nine Justices appointed by the President and confirmed by three fifths of the National Assembly. They serve one non-renewable term and exercise the judicial-review power set by the operative Constitution."
          emblem="court"
          tabs={[
            { href: "/court", label: "Court overview", exact: true },
            { href: "/constitution", label: "Constitution" },
            { href: "/assembly/accountability", label: "Accountability" },
            { href: "/assembly", label: "National Assembly" },
          ]}
          tabLabel="Court and constitutional sections"
          stats={[
            { label: "Turn", value: turn },
            { label: "Date", value: date },
            { label: "Justices seated", value: `${seated} of ${court.seats.length}` },
            { label: "Vacancies", value: court.vacancies },
            { label: "Open cases", value: openCases },
          ]}
        />

        <section className="lr-card lr-card-pad mt-5" aria-label="Court session">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="lr-label">Session</p>
              <h2 className="mt-1 text-xl font-semibold">Constitutional review in Terena</h2>
              <p className="lr-meta mt-1 max-w-3xl">
                The Court reviews bills, executive acts, provincial acts, emergency measures and
                officials against the Constitution. A binding strike on a pending bill marks that
                bill failed.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="lr-status">
                {seated} of {court.seats.length} seats filled
              </span>
              <span className="lr-status">
                {court.nominations.length} pending confirmation
                {court.nominations.length === 1 ? "" : "s"}
              </span>
              <span className="lr-status">{court.cases.length} cases on record</span>
            </div>
          </div>
        </section>

        {notice ? (
          <div
            className={`lr-alert mt-4 ${
              notice.tone === "error" ? "lr-alert-error" : "lr-alert-success"
            }`}
            role="status"
          >
            {notice.text}
          </div>
        ) : null}

        <nav className="mt-5 flex flex-wrap gap-2" aria-label="Court sections">
          {(
            [
              ["court", "Bench and appointments"],
              ["cases", `Cases (${court.cases.length})`],
              ["history", "History"],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              aria-pressed={tab === key}
              className={`lr-btn lr-btn-sm ${tab === key ? "lr-btn-primary" : ""}`}
            >
              {text}
            </button>
          ))}
        </nav>

        {tab === "court" ? (
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <section className="lr-card lr-card-pad" aria-labelledby="bench-heading">
                <div className="lr-row">
                  <div>
                    <h2 id="bench-heading" className="lr-section-title">
                      The Bench
                    </h2>
                    <p className="lr-meta mt-1">
                      The Constitution bars serving Justices from holding party membership. A party
                      recorded for a Justice is shown as former affiliation.
                    </p>
                  </div>
                  <span className="lr-status shrink-0">{seated} seated</span>
                </div>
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
                      {court.seats.map((seat) => (
                        <tr key={seat.seatIndex}>
                          <th scope="row">
                            <span className="block font-medium">Seat {seat.seatIndex + 1}</span>
                            {seat.chief ? (
                              <span className="lr-status lr-status-accent mt-1">Chief Justice</span>
                            ) : null}
                          </th>
                          <td>
                            {seat.occupied ? (
                              <span className="font-medium">{seat.holderName}</span>
                            ) : (
                              <>
                                <span className="block font-medium text-[var(--lr-muted)]">
                                  Vacant
                                </span>
                                <span className="mt-0.5 block max-w-64 text-xs text-[var(--lr-muted)]">
                                  {vacancyText(seat.vacancyReason)}
                                </span>
                              </>
                            )}
                          </td>
                          <td>{seat.occupied ? justicePartyLabel(seat.party) : "Not seated"}</td>
                          <td className="tabular-nums">
                            {seat.occupied
                              ? (seat.appointedDate ?? "Not recorded")
                              : "Not applicable"}
                          </td>
                          <td className="tabular-nums">
                            {seat.occupied ? (seat.termEnds ?? "Not recorded") : "Not applicable"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="lr-card lr-card-pad" aria-labelledby="confirmations-heading">
                <div className="lr-row">
                  <div>
                    <h2 id="confirmations-heading" className="lr-section-title">
                      Pending confirmations
                    </h2>
                    <p className="lr-meta mt-1">
                      Confirmation requires {requiredSeats} Assembly seats. Members cast one ballot
                      for each nomination.
                    </p>
                  </div>
                  <span className="lr-status shrink-0">{court.nominations.length} pending</span>
                </div>
                {court.nominations.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--lr-muted)]">
                    No nomination is awaiting Assembly confirmation.
                  </p>
                ) : (
                  <div className="mt-4 grid gap-4">
                    {court.nominations.map((nomination) => {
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
                            <div>
                              <p className="lr-label">
                                Seat {nomination.seatIndex + 1} · confirmation closes{" "}
                                {nomination.closesDate}
                              </p>
                              <h3 className="mt-1 text-lg font-semibold">
                                {nomination.nomineeName}
                              </h3>
                              <p className="mt-0.5 text-sm text-[var(--lr-muted)]">
                                {justiceNomineePartyLabel(nomination.party)}
                              </p>
                            </div>
                            <span className="lr-status shrink-0">{label(nomination.status)}</span>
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
                              <dd className="text-xl font-semibold tabular-nums">
                                {requiredSeats}
                              </dd>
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
                            {counted} of {requiredSeats} required seats recorded · Abstaining{" "}
                            {abstainSeats}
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
                                  post(
                                    `confirm-${nomination.id}-${vote}`,
                                    {
                                      action: "confirmation_vote",
                                      nominationId: nomination.id,
                                      vote,
                                    },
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
                                post(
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
            </div>

            <aside className="space-y-5">
              <section className="lr-card lr-card-pad" aria-labelledby="court-facts-heading">
                <h2 id="court-facts-heading" className="lr-section-title">
                  Court at a glance
                </h2>
                <dl className="mt-3 text-sm">
                  <div className="lr-kv">
                    <dt>Seats on the Court</dt>
                    <dd>{court.seats.length}</dd>
                  </div>
                  <div className="lr-kv">
                    <dt>Justices seated</dt>
                    <dd>{seated}</dd>
                  </div>
                  <div className="lr-kv">
                    <dt>Vacancies</dt>
                    <dd>{court.vacancies}</dd>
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
                    <dd>{court.cases.length}</dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs leading-relaxed text-[var(--lr-muted)]">
                  Justices serve one non-renewable term. They hear constitutional review, competence
                  disputes, emergency review and impeachment cases under the Constitution.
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

              <section className="lr-card lr-card-pad" aria-labelledby="nominate-heading">
                <h2 id="nominate-heading" className="lr-section-title">
                  Nominate a Justice
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                  The sitting President nominates a legal professional with no party membership and
                  no incompatible office. The Assembly must then confirm by three fifths of its
                  seats.
                </p>
                {!signedIn ? (
                  <p className="mt-3 text-sm text-[var(--lr-muted)]">
                    <Link href="/login" className="lr-link font-medium">
                      Sign in
                    </Link>{" "}
                    to act.
                  </p>
                ) : !roles.president ? (
                  <p className="mt-3 text-sm text-[var(--lr-muted)]">
                    Only the sitting President may submit a nomination.
                  </p>
                ) : (
                  <form
                    className="mt-4 grid gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void post(
                        "nominate",
                        {
                          action: "nominate",
                          seatIndex: Number(seatIndex),
                          nomineeKind,
                          nomineeId,
                        },
                        "Nomination submitted for Assembly confirmation."
                      );
                    }}
                  >
                    <label className="text-sm">
                      <span className="block font-medium">Vacant or open seat</span>
                      <select
                        className="lr-input mt-1 w-full"
                        value={seatIndex}
                        onChange={(event) => setSeatIndex(event.target.value)}
                      >
                        {court.seats.map((seat) => (
                          <option key={seat.seatIndex} value={seat.seatIndex}>
                            Seat {seat.seatIndex + 1}
                            {seat.chief ? " (Chief Justice)" : ""};{" "}
                            {seat.occupied ? "occupied" : "vacant"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="block font-medium">Nominee type</span>
                      <select
                        className="lr-input mt-1 w-full"
                        value={nomineeKind}
                        onChange={(event) => setNomineeKind(event.target.value as "npp" | "player")}
                      >
                        <option value="player">Player character</option>
                        <option value="npp">NPC political figure</option>
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="block font-medium">Nominee record id</span>
                      <input
                        className="lr-input mt-1 w-full"
                        required
                        pattern="[a-fA-F0-9]{24}"
                        value={nomineeId}
                        onChange={(event) => setNomineeId(event.target.value)}
                        placeholder="24-character character or NPC id"
                      />
                    </label>
                    <div>
                      <button
                        className="lr-btn lr-btn-primary w-full"
                        disabled={busy !== null}
                        type="submit"
                      >
                        Submit nomination
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </aside>
          </div>
        ) : null}

        {tab === "cases" ? (
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section className="lr-card lr-card-pad" aria-labelledby="docket-heading">
              <div className="lr-row">
                <div>
                  <h2 id="docket-heading" className="lr-section-title">
                    Docket
                  </h2>
                  <p className="lr-meta mt-1">
                    Open and decided constitutional cases. Seated NPC Justices cast votes from the
                    case record during the turn; the Court rules once every seated Justice has
                    voted.
                  </p>
                </div>
                <span className="lr-status shrink-0">{court.cases.length} cases</span>
              </div>
              {court.cases.length === 0 ? (
                <div className="lr-empty mt-4">No constitutional case has been filed.</div>
              ) : (
                <div className="mt-4 grid gap-4">
                  {[...court.cases].reverse().map((legalCase) => {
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
                              {label(legalCase.kind)} · {label(legalCase.ground)} ·{" "}
                              {label(legalCase.challengedType)}
                              {legalCase.challengedId ? ` ${legalCase.challengedId}` : ""}
                            </p>
                            <h3 className="mt-1 text-lg font-semibold">{legalCase.title}</h3>
                          </div>
                          <span className="lr-status shrink-0">{label(legalCase.status)}</span>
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
                                ? `${label(legalCase.outcome.decision)} (${legalCase.outcome.binding ? "binding" : "advisory"})`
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
                                  post(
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
                                post(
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

            <aside>
              <section className="lr-card lr-card-pad" aria-labelledby="file-case-heading">
                <h2 id="file-case-heading" className="lr-section-title">
                  File a constitutional case
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                  Challenging a bill can stop its progress: a binding strike marks a pending bill
                  failed. The operative judicial-review mode decides whether the ruling binds,
                  advises, or reaches only manifest breaches.
                </p>
                {!signedIn ? (
                  <p className="mt-3 text-sm text-[var(--lr-muted)]">
                    <Link href="/login" className="lr-link font-medium">
                      Sign in
                    </Link>{" "}
                    to file a case.
                  </p>
                ) : !roles.citizen ? (
                  <p className="mt-3 text-sm text-[var(--lr-muted)]">
                    Only a Terenan character may file a case.
                  </p>
                ) : (
                  <form
                    className="mt-4 grid gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void post(
                        "file_case",
                        {
                          action: "file_case",
                          title: caseTitle,
                          kind: caseKind,
                          ground: caseGround,
                          challengedType,
                          challengedId: challengedId || undefined,
                          question,
                        },
                        "The constitutional case was filed."
                      );
                    }}
                  >
                    <label className="text-sm">
                      <span className="block font-medium">Case title</span>
                      <input
                        className="lr-input mt-1 w-full"
                        required
                        minLength={4}
                        value={caseTitle}
                        onChange={(event) => setCaseTitle(event.target.value)}
                      />
                    </label>
                    <label className="text-sm">
                      <span className="block font-medium">Case type</span>
                      <select
                        className="lr-input mt-1 w-full"
                        value={caseKind}
                        onChange={(event) => setCaseKind(event.target.value)}
                      >
                        <option value="constitutional_review">Constitutional review</option>
                        <option value="competence_dispute">Competence dispute</option>
                        <option value="emergency_review">Emergency review</option>
                        <option value="impeachment">Impeachment</option>
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="block font-medium">Ground</span>
                      <select
                        className="lr-input mt-1 w-full"
                        value={caseGround}
                        onChange={(event) => setCaseGround(event.target.value)}
                      >
                        <option value="proportionality">Proportionality</option>
                        <option value="manifest">Manifest breach</option>
                        <option value="competence">Competence</option>
                        <option value="procedure">Procedure</option>
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="block font-medium">Challenged act type</span>
                      <select
                        className="lr-input mt-1 w-full"
                        value={challengedType}
                        onChange={(event) => setChallengedType(event.target.value)}
                      >
                        <option value="bill">Bill</option>
                        <option value="executive_act">Executive act</option>
                        <option value="provincial_act">Provincial act</option>
                        <option value="emergency">Emergency</option>
                        <option value="official">Official</option>
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="block font-medium">Challenged record id (optional)</span>
                      <input
                        className="lr-input mt-1 w-full"
                        value={challengedId}
                        onChange={(event) => setChallengedId(event.target.value)}
                      />
                    </label>
                    <label className="text-sm">
                      <span className="block font-medium">Constitutional question</span>
                      <textarea
                        className="lr-input mt-1 min-h-24 w-full"
                        required
                        minLength={8}
                        value={question}
                        onChange={(event) => setQuestion(event.target.value)}
                      />
                    </label>
                    <div>
                      <button
                        className="lr-btn lr-btn-primary w-full"
                        disabled={busy !== null}
                        type="submit"
                      >
                        File case
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </aside>
          </div>
        ) : null}

        {tab === "history" ? (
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
              <span className="lr-status shrink-0">{court.history.length} entries</span>
            </div>
            {court.history.length === 0 ? (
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
                    {[...court.history].reverse().map((entry) => (
                      <tr key={entry.id}>
                        <td className="tabular-nums">{entry.turn}</td>
                        <td className="whitespace-nowrap tabular-nums">{entry.date}</td>
                        <td>{label(entry.kind)}</td>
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
        ) : null}
        <p className="mt-5 text-xs text-[var(--lr-ink-muted)]">
          The Chief Justice presides over the Court. Seated Justices serve one non-renewable term
          and hear cases under the operative Constitution.
        </p>
      </div>
    </div>
  );
}
