"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { PortraitNoticeLink } from "@/components/portraits/PortraitNoticeLink";
import { terenaJusticeConfirmationSeats } from "@/lib/countries/ter/rules/judiciary";
import {
  CourtBench,
  CourtCases,
  CourtConfirmations,
  CourtFactsCard,
  CourtHistory,
} from "./CourtSections";
import type { CourtReadModel, CourtRoles } from "./courtTypes";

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
  roles: CourtRoles;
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
        <PortraitNoticeLink className="mt-2" />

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
                <CourtBench seats={court.seats} />
              </section>

              <CourtConfirmations
                nominations={court.nominations}
                requiredSeats={requiredSeats}
                busy={busy}
                onPost={post}
              />
            </div>

            <aside className="space-y-5">
              <CourtFactsCard
                seatCount={court.seats.length}
                seated={seated}
                vacancies={court.vacancies}
                requiredSeats={requiredSeats}
                openCases={openCases}
                caseCount={court.cases.length}
              />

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
            <CourtCases cases={court.cases} signedIn={signedIn} busy={busy} onPost={post} />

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

        {tab === "history" ? <CourtHistory history={court.history} /> : null}
        <p className="mt-5 text-xs text-[var(--lr-ink-muted)]">
          The Chief Justice presides over the Court. Seated Justices serve one non-renewable term
          and hear cases under the operative Constitution.
        </p>
      </div>
    </div>
  );
}
