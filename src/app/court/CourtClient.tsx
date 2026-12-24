"use client";

import { useState } from "react";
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

function seatById(seats: Seat[], index: number) {
  return seats.find((seat) => seat.seatIndex === index);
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
            { label: "Vacancies", value: court.vacancies },
            { label: "Cases", value: court.cases.length },
          ]}
        />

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

        <nav className="mt-5 flex gap-2" aria-label="Court sections">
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
          <div className="mt-6 grid gap-6">
            <section>
              <h2 className="text-lg font-semibold">The Bench</h2>
              <p className="mt-1 text-sm text-[var(--lr-ink-muted)]">
                The Constitution bars serving Justices from holding party membership. A party
                recorded for a Justice is shown as former affiliation.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {court.seats.map((seat) => (
                  <article key={seat.seatIndex} className="lr-card p-4">
                    <p className="text-xs uppercase tracking-wide text-[var(--lr-ink-muted)]">
                      Seat {seat.seatIndex + 1}
                      {seat.chief ? " · Chief Justice" : ""}
                    </p>
                    <h3 className="mt-1 font-semibold">
                      {seat.occupied ? seat.holderName : "Vacant"}
                    </h3>
                    {seat.occupied ? (
                      <dl className="mt-2 space-y-1 text-xs text-[var(--lr-ink-muted)]">
                        <div>
                          <dt className="inline">Political party: </dt>
                          <dd className="inline">{justicePartyLabel(seat.party)}</dd>
                        </div>
                        <div>
                          <dt className="inline">Appointed: </dt>
                          <dd className="inline">{seat.appointedDate ?? "Not recorded"}</dd>
                        </div>
                        <div>
                          <dt className="inline">Term ends: </dt>
                          <dd className="inline">{seat.termEnds ?? "Not recorded"}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="mt-2 text-xs text-[var(--lr-ink-muted)]">
                        {seat.vacancyReason
                          ? seat.vacancyReason
                              .replace(/_/g, " ")
                              .replace(/^./, (letter) => letter.toUpperCase())
                          : "Awaiting a presidential nomination and Assembly confirmation."}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </section>

            <section>
              <h2 className="text-lg font-semibold">Pending confirmations</h2>
              {court.nominations.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                  No nomination is awaiting Assembly confirmation.
                </p>
              ) : (
                <div className="mt-3 grid gap-3">
                  {court.nominations.map((nomination) => {
                    const forSeats = Object.values(nomination.ballots)
                      .filter((ballot) => ballot.vote === "for")
                      .reduce((sum, ballot) => sum + ballot.seats, 0);
                    const againstSeats = Object.values(nomination.ballots)
                      .filter((ballot) => ballot.vote === "against")
                      .reduce((sum, ballot) => sum + ballot.seats, 0);
                    const required = terenaJusticeConfirmationSeats();
                    return (
                      <article key={nomination.id} className="lr-card p-4">
                        <p className="text-xs uppercase tracking-wide text-[var(--lr-ink-muted)]">
                          Seat {nomination.seatIndex + 1} · confirmation closes{" "}
                          {nomination.closesDate}
                        </p>
                        <h3 className="mt-1 font-semibold">{nomination.nomineeName}</h3>
                        <p className="text-sm text-[var(--lr-ink-muted)]">
                          {justiceNomineePartyLabel(nomination.party)}
                        </p>
                        <p className="mt-1 text-xs text-[var(--lr-ink-muted)]">
                          Confirmation requires {required} Assembly seats · For {forSeats} · Against{" "}
                          {againstSeats}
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

            <section>
              <h2 className="text-lg font-semibold">Nominate a Justice</h2>
              <p className="mt-1 text-sm text-[var(--lr-ink-muted)]">
                The sitting President nominates a legal professional with no party membership and no
                incompatible office. The Assembly must then confirm by three fifths of its seats.
              </p>
              {!signedIn ? (
                <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">Sign in to act.</p>
              ) : !roles.president ? (
                <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                  Only the sitting President may submit a nomination.
                </p>
              ) : (
                <form
                  className="mt-3 grid gap-3 sm:grid-cols-2"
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
                          {seat.chief ? " (Chief Justice)" : ""} —{" "}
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
                  <label className="text-sm sm:col-span-2">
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
                  <div className="sm:col-span-2">
                    <button
                      className="lr-btn lr-btn-primary"
                      disabled={busy !== null}
                      type="submit"
                    >
                      Submit nomination
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        ) : null}

        {tab === "cases" ? (
          <div className="mt-6 grid gap-6">
            <section>
              <h2 className="text-lg font-semibold">File a constitutional case</h2>
              <p className="mt-1 text-sm text-[var(--lr-ink-muted)]">
                Challenging a bill can stop its progress: a binding strike marks a pending bill
                failed. The operative judicial-review mode decides whether the ruling binds,
                advises, or reaches only manifest breaches.
              </p>
              {!signedIn ? (
                <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">Sign in to file a case.</p>
              ) : !roles.citizen ? (
                <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                  Only a Terenan character may file a case.
                </p>
              ) : (
                <form
                  className="mt-3 grid gap-3 sm:grid-cols-2"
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
                  <label className="text-sm sm:col-span-2">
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
                  <label className="text-sm sm:col-span-2">
                    <span className="block font-medium">Constitutional question</span>
                    <textarea
                      className="lr-input mt-1 min-h-20 w-full"
                      required
                      minLength={8}
                      value={question}
                      onChange={(event) => setQuestion(event.target.value)}
                    />
                  </label>
                  <div className="sm:col-span-2">
                    <button
                      className="lr-btn lr-btn-primary"
                      disabled={busy !== null}
                      type="submit"
                    >
                      File case
                    </button>
                  </div>
                </form>
              )}
            </section>

            <section>
              <h2 className="text-lg font-semibold">Docket</h2>
              {court.cases.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                  No constitutional case has been filed.
                </p>
              ) : (
                <div className="mt-3 grid gap-3">
                  {[...court.cases].reverse().map((legalCase) => {
                    const votes = Object.values(legalCase.votes);
                    const strike = votes.filter((vote) => vote.vote === "strike").length;
                    const uphold = votes.filter((vote) => vote.vote === "uphold").length;
                    return (
                      <article key={legalCase.id} className="lr-card p-4">
                        <p className="text-xs uppercase tracking-wide text-[var(--lr-ink-muted)]">
                          {label(legalCase.kind)} · {label(legalCase.ground)} ·{" "}
                          {legalCase.challengedType}
                          {legalCase.challengedId ? ` ${legalCase.challengedId}` : ""} · filed turn{" "}
                          {legalCase.openedTurn}
                        </p>
                        <h3 className="mt-1 font-semibold">{legalCase.title}</h3>
                        <p className="mt-1 text-sm">{legalCase.question}</p>
                        <p className="mt-2 text-xs text-[var(--lr-ink-muted)]">
                          Filed by {legalCase.filedBy} · Status: {legalCase.status} · Votes: strike{" "}
                          {strike}, uphold {uphold}
                          {legalCase.outcome
                            ? ` · Ruling: ${label(legalCase.outcome.decision)} (${legalCase.outcome.binding ? "binding" : "advisory"})`
                            : ""}
                        </p>
                        {legalCase.outcome?.reason ? (
                          <p className="mt-1 text-sm">{legalCase.outcome.reason}</p>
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
              <p className="mt-3 text-xs text-[var(--lr-ink-muted)]">
                Seated NPC Justices cast their votes from the case record during the native turn;
                the Court rules once every seated Justice has voted.
              </p>
            </section>
          </div>
        ) : null}

        {tab === "history" ? (
          <section className="mt-6">
            <h2 className="text-lg font-semibold">Court history</h2>
            {court.history.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--lr-ink-muted)]">
                The Court has no recorded history yet.
              </p>
            ) : (
              <ol className="mt-3 grid gap-2">
                {[...court.history].reverse().map((entry) => (
                  <li key={entry.id} className="lr-card p-3 text-sm">
                    <span className="text-xs text-[var(--lr-ink-muted)]">
                      Turn {entry.turn} · {entry.date} · {label(entry.kind)}
                      {entry.seatIndex != null ? ` · seat ${Number(entry.seatIndex) + 1}` : ""}
                    </span>
                    <p className="mt-1">{entry.summary}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        ) : null}
        <p className="mt-6 text-xs text-[var(--lr-ink-muted)]">
          {seatById(court.seats, 0)?.seatTitle ? "Chief Justice presides over the Court." : ""}
        </p>
      </div>
    </div>
  );
}
