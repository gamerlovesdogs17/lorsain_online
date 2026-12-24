"use client";

import { useState } from "react";
import type { TerenaExecutivePageRead } from "@/lib/countries/ter/executive/read";

const API = "/api/country/ter/executive?resource=executive";

const KIND_LABELS: Record<string, string> = {
  major_regulation: "Major regulation",
  minor_regulation: "Minor regulation",
  directive: "Directive",
};

export function ExecutiveClient({
  initialModel,
  embedded = false,
}: {
  initialModel: TerenaExecutivePageRead | null;
  embedded?: boolean;
}) {
  const [model, setModel] = useState<TerenaExecutivePageRead | null>(initialModel);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [positionId, setPositionId] = useState("");
  const [nppId, setNppId] = useState("");
  const [regKind, setRegKind] = useState("major_regulation");
  const [regTitle, setRegTitle] = useState("");
  const [regText, setRegText] = useState("");
  const [regBasis, setRegBasis] = useState("");
  const [regScope, setRegScope] = useState("president");
  const [treatyTitle, setTreatyTitle] = useState("");
  const [treatySummary, setTreatySummary] = useState("");
  const [treatyPartner, setTreatyPartner] = useState("");
  const [treatyCategory, setTreatyCategory] = useState("cooperation");

  const refresh = async () => {
    const res = await fetch(API, { cache: "no-store" });
    if (res.ok) setModel((await res.json()) as TerenaExecutivePageRead);
  };

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setError(
          typeof data.error === "string" ? data.error : "The action could not be completed."
        );
      } else {
        setMessage(typeof data.message === "string" ? data.message : "Action recorded.");
        if (body.action === "appoint_minister") setNppId("");
        if (body.action === "issue_regulation") {
          setRegTitle("");
          setRegText("");
          setRegBasis("");
        }
        if (body.action === "propose_treaty") {
          setTreatyTitle("");
          setTreatySummary("");
          setTreatyPartner("");
        }
      }
      await refresh();
    } catch {
      setError("The action could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  if (!model) {
    return (
      <section>
        <h1 className="text-2xl font-semibold">Executive powers</h1>
        <p className="lr-alert lr-alert-error mt-4" role="alert">
          The executive record could not be loaded. Please try again shortly.
        </p>
      </section>
    );
  }

  const vacantSeats = model.ministers.filter((seat) => !seat.holderName);
  const occupiedSeats = model.ministers.filter((seat) => seat.holderName);

  return (
    <section className="space-y-6" aria-live="polite">
      {embedded ? null : (
        <header>
          <p className="lr-kicker">Terena Republic · Executive and Assembly review</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Executive powers</h1>
          <p className="lr-lede mt-2 max-w-3xl text-sm text-[var(--lr-muted)]">
            The President appoints and removes ministers, issues lawful regulations and proposes
            treaties. The National Assembly reviews regulations and votes on treaties according to
            the constitutional order in force.
          </p>
          <p className="lr-meta mt-2">Current turn {model.currentTurn}</p>
        </header>
      )}

      {message ? <div className="lr-alert">{message}</div> : null}
      {error ? (
        <div className="lr-alert lr-alert-error" role="alert">
          {error}
        </div>
      ) : null}

      <section aria-labelledby="cabinet-heading" className="space-y-3">
        <h2 id="cabinet-heading" className="text-lg font-semibold">
          Cabinet
        </h2>
        {model.viewer.isPresident ? (
          <div className="rounded border border-[var(--lr-card-border)] p-4">
            <h3 className="text-sm font-semibold">Appoint a minister</h3>
            <div className="mt-2 grid gap-2 md:grid-cols-3">
              <label className="text-sm">
                Ministry
                <select
                  value={positionId}
                  onChange={(event) => setPositionId(event.target.value)}
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
                >
                  <option value="">Select a ministry</option>
                  {vacantSeats.map((seat) => (
                    <option key={seat.positionId} value={seat.positionId}>
                      {seat.positionName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                Appointee
                <select
                  value={nppId}
                  onChange={(event) => setNppId(event.target.value)}
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
                >
                  <option value="">Select a citizen</option>
                  {model.candidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name} ({candidate.party})
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={busy || !positionId || !nppId}
                  onClick={() => void act({ action: "appoint_minister", positionId, nppId })}
                  className="lr-btn lr-btn-sm"
                >
                  Appoint minister
                </button>
              </div>
            </div>
          </div>
        ) : null}
        <div className="grid gap-3 md:grid-cols-2">
          {occupiedSeats.map((seat) => (
            <article
              key={seat.positionId}
              className="flex items-start justify-between gap-3 rounded border border-[var(--lr-card-border)] p-3"
            >
              <div>
                <p className="text-sm font-medium">{seat.positionName}</p>
                <p className="lr-meta mt-1">
                  {seat.holderName}
                  {seat.party ? ` (${seat.party})` : ""}
                </p>
              </div>
              {model.viewer.isPresident ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act({
                      action: "remove_minister",
                      positionId: seat.positionId,
                    })
                  }
                  className="rounded border border-[var(--lr-card-border)] px-2 py-1 text-xs disabled:opacity-50"
                >
                  Remove
                </button>
              ) : null}
            </article>
          ))}
        </div>
        {vacantSeats.length > 0 ? (
          <p className="lr-meta text-sm">
            Vacant ministries: {vacantSeats.map((seat) => seat.positionName).join(", ")}.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="regulations-heading" className="space-y-3">
        <h2 id="regulations-heading" className="text-lg font-semibold">
          Executive regulations
        </h2>
        {model.viewer.isPresident ? (
          <div className="rounded border border-[var(--lr-card-border)] p-4">
            <h3 className="text-sm font-semibold">Issue a regulation or directive</h3>
            <div className="mt-2 grid gap-2 md:grid-cols-3">
              <label className="text-sm">
                Instrument
                <select
                  value={regKind}
                  onChange={(event) => setRegKind(event.target.value)}
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
                >
                  {Object.entries(KIND_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                Scope
                <select
                  value={regScope}
                  onChange={(event) => setRegScope(event.target.value)}
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
                >
                  <option value="president">President</option>
                  {model.ministers.map((seat) => (
                    <option key={seat.positionId} value={seat.positionId}>
                      {seat.positionName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                Legal basis
                <input
                  value={regBasis}
                  onChange={(event) => setRegBasis(event.target.value)}
                  maxLength={200}
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
                />
              </label>
            </div>
            <label className="mt-2 block text-sm">
              Title
              <input
                value={regTitle}
                onChange={(event) => setRegTitle(event.target.value)}
                maxLength={160}
                className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
              />
            </label>
            <label className="mt-2 block text-sm">
              Text
              <textarea
                value={regText}
                onChange={(event) => setRegText(event.target.value)}
                maxLength={1200}
                rows={3}
                className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
              />
            </label>
            <button
              type="button"
              disabled={busy || !regTitle.trim() || !regText.trim() || !regBasis.trim()}
              onClick={() =>
                void act({
                  action: "issue_regulation",
                  kind: regKind,
                  title: regTitle,
                  text: regText,
                  legalBasis: regBasis,
                  scope: regScope,
                })
              }
              className="lr-btn lr-btn-sm mt-3"
            >
              Issue instrument
            </button>
          </div>
        ) : null}
        {model.regulations.length === 0 ? (
          <p className="lr-meta text-sm">No executive regulations are on record.</p>
        ) : (
          model.regulations.map((row) => (
            <article key={row.id} className="rounded border border-[var(--lr-card-border)] p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="lr-status">{row.status.replaceAll("_", " ")}</span>
                <span className="lr-meta">
                  {KIND_LABELS[row.kind] ?? row.kind} · {row.issuerName} · {row.issuedDate}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium">{row.title}</p>
              <p className="mt-1 text-sm">{row.text}</p>
              <p className="lr-meta mt-1">Legal basis: {row.legalBasis}</p>
              {row.status === "under_review" ? (
                <p className="lr-meta mt-1">
                  Review closes {row.reviewEndsDate ?? "when the Assembly ballot ends"}. Recorded
                  seats: {row.seatsFor} for annulment, {row.seatsAgainst} against,{" "}
                  {row.seatsAbstain} abstaining.
                </p>
              ) : null}
              {row.status === "under_review" &&
              model.viewer.isAssemblyMember &&
              !row.viewerVoted ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {(["annul", "uphold", "abstain"] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void act({ action: "vote_regulation", regulationId: row.id, choice })
                      }
                      className="rounded border border-[var(--lr-card-border)] px-3 py-1 text-sm disabled:opacity-50"
                    >
                      {choice === "annul"
                        ? "Vote to annul"
                        : choice === "uphold"
                          ? "Vote to uphold"
                          : "Abstain"}
                    </button>
                  ))}
                </div>
              ) : null}
            </article>
          ))
        )}
      </section>

      <section aria-labelledby="treaties-heading" className="space-y-3">
        <h2 id="treaties-heading" className="text-lg font-semibold">
          Treaties
        </h2>
        {model.viewer.isPresident ? (
          <div className="rounded border border-[var(--lr-card-border)] p-4">
            <h3 className="text-sm font-semibold">Propose a treaty for Assembly review</h3>
            <div className="mt-2 grid gap-2 md:grid-cols-3">
              <label className="text-sm">
                Title
                <input
                  value={treatyTitle}
                  onChange={(event) => setTreatyTitle(event.target.value)}
                  maxLength={160}
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
                />
              </label>
              <label className="text-sm">
                Partner
                <input
                  value={treatyPartner}
                  onChange={(event) => setTreatyPartner(event.target.value)}
                  maxLength={160}
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
                />
              </label>
              <label className="text-sm">
                Category
                <select
                  value={treatyCategory}
                  onChange={(event) => setTreatyCategory(event.target.value)}
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
                >
                  <option value="cooperation">Cooperation</option>
                  <option value="trade">Trade</option>
                  <option value="defence">Defence</option>
                  <option value="other">Other</option>
                </select>
              </label>
            </div>
            <label className="mt-2 block text-sm">
              Summary
              <textarea
                value={treatySummary}
                onChange={(event) => setTreatySummary(event.target.value)}
                maxLength={1200}
                rows={2}
                className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
              />
            </label>
            <button
              type="button"
              disabled={
                busy || !treatyTitle.trim() || !treatyPartner.trim() || !treatySummary.trim()
              }
              onClick={() =>
                void act({
                  action: "propose_treaty",
                  title: treatyTitle,
                  summary: treatySummary,
                  partner: treatyPartner,
                  category: treatyCategory,
                })
              }
              className="lr-btn lr-btn-sm mt-3"
            >
              Propose treaty
            </button>
          </div>
        ) : null}
        {model.treaties.length === 0 ? (
          <p className="lr-meta text-sm">No treaties are on record.</p>
        ) : (
          model.treaties.map((row) => (
            <article key={row.id} className="rounded border border-[var(--lr-card-border)] p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="lr-status">{row.status.replaceAll("_", " ")}</span>
                <span className="lr-meta">
                  {row.partner} · {row.category} · proposed by {row.proposedByName} on turn{" "}
                  {row.proposedTurn}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium">{row.title}</p>
              <p className="mt-1 text-sm">{row.summary}</p>
              {row.status === "voting" ? (
                <p className="lr-meta mt-1">
                  Voting closes on turn {row.votingEndsTurn ?? "unknown"}. Recorded seats:{" "}
                  {row.seatsFor} for ratification, {row.seatsAgainst} against, {row.seatsAbstain}{" "}
                  abstaining.
                </p>
              ) : null}
              {row.status === "voting" && model.viewer.isAssemblyMember && !row.viewerVoted ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {(["ratify", "reject", "abstain"] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      disabled={busy}
                      onClick={() => void act({ action: "vote_treaty", treatyId: row.id, choice })}
                      className="rounded border border-[var(--lr-card-border)] px-3 py-1 text-sm disabled:opacity-50"
                    >
                      {choice === "ratify"
                        ? "Vote to ratify"
                        : choice === "reject"
                          ? "Vote to reject"
                          : "Abstain"}
                    </button>
                  ))}
                </div>
              ) : null}
            </article>
          ))
        )}
      </section>
    </section>
  );
}
