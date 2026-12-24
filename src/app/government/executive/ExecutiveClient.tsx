"use client";

import { useState } from "react";
import Link from "next/link";
import type { TerenaExecutivePageRead } from "@/lib/countries/ter/executive/read";

const API = "/api/country/ter/executive?resource=executive";

const KIND_LABELS: Record<string, string> = {
  major_regulation: "Major regulation",
  minor_regulation: "Minor regulation",
  directive: "Directive",
};

const TREATY_CATEGORY_LABELS: Record<string, string> = {
  cooperation: "Cooperation",
  trade: "Trade",
  defence: "Defence",
  other: "Other",
};

function plain(value: string): string {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function VoteBar({
  forSeats,
  againstSeats,
  abstainSeats,
  required,
  label,
}: {
  forSeats: number;
  againstSeats: number;
  abstainSeats: number;
  required: number | null;
  label: string;
}) {
  const total = forSeats + againstSeats + abstainSeats;
  const threshold = required && required > 0 ? required : null;
  const forWidth = total > 0 ? (forSeats / total) * 100 : 0;
  const againstWidth = total > 0 ? (againstSeats / total) * 100 : 0;
  return (
    <div className="mt-3">
      <div
        className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--lr-surface-muted)]"
        role="img"
        aria-label={`${label}: ${forSeats} for, ${againstSeats} against, ${abstainSeats} abstaining`}
      >
        <span style={{ width: `${forWidth}%`, background: "var(--lr-positive)" }} />
        <span style={{ width: `${againstWidth}%`, background: "var(--lr-negative)" }} />
      </div>
      <p className="lr-meta mt-1.5 text-xs">
        {forSeats} for · {againstSeats} against · {abstainSeats} abstaining
        {threshold ? ` · ${threshold} seats required` : ""}
      </p>
    </div>
  );
}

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
        if (body.action === "appoint_minister") {
          setNppId("");
          setPositionId("");
        }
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
      <section className="mt-5">
        <h1 className="text-2xl font-semibold">Executive powers</h1>
        <p className="lr-alert lr-alert-error mt-4" role="alert">
          The executive record could not be loaded. Please try again shortly.
        </p>
      </section>
    );
  }

  const vacantSeats = model.ministers.filter((seat) => !seat.holderName);
  const occupiedSeats = model.ministers.filter((seat) => seat.holderName);
  const pendingRegulations = model.regulations.filter(
    (row) => row.status === "under_review"
  ).length;
  const votingTreaties = model.treaties.filter((row) => row.status === "voting").length;

  return (
    <section className="mt-5 space-y-5" aria-live="polite">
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

      {message ? (
        <div className="lr-alert lr-alert-success" role="status">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="lr-alert lr-alert-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className="lr-grid lr-grid-4" aria-label="Executive summary">
        <div className="lr-stat">
          <p className="lr-label">Ministries filled</p>
          <p className="lr-stat-value">
            {occupiedSeats.length} of {model.ministers.length}
          </p>
          <p className="lr-meta mt-1 text-xs">
            {vacantSeats.length === 0
              ? "Every portfolio has a minister"
              : `${vacantSeats.length} vacant`}
          </p>
        </div>
        <div className="lr-stat">
          <p className="lr-label">Executive instruments</p>
          <p className="lr-stat-value">{model.regulations.length}</p>
          <p className="lr-meta mt-1 text-xs">{pendingRegulations} under Assembly review</p>
        </div>
        <div className="lr-stat">
          <p className="lr-label">Treaties</p>
          <p className="lr-stat-value">{model.treaties.length}</p>
          <p className="lr-meta mt-1 text-xs">{votingTreaties} open for ratification</p>
        </div>
        <div className="lr-stat">
          <p className="lr-label">Your role</p>
          <p className="lr-stat-value">
            {model.viewer.isPresident
              ? "President"
              : model.viewer.isAssemblyMember
                ? "Assembly member"
                : "Observer"}
          </p>
          <p className="lr-meta mt-1 text-xs">
            {model.viewer.isPresident
              ? "You may appoint ministers and issue instruments"
              : model.viewer.isAssemblyMember
                ? "You may vote on reviews and treaties"
                : "Public view of executive records"}
          </p>
        </div>
      </section>

      <nav className="flex flex-wrap gap-2" aria-label="Executive page sections">
        <a href="#cabinet-heading" className="lr-btn lr-btn-sm">
          Cabinet
        </a>
        <a href="#regulations-heading" className="lr-btn lr-btn-sm">
          Regulations ({model.regulations.length})
        </a>
        <a href="#treaties-heading" className="lr-btn lr-btn-sm">
          Treaties ({model.treaties.length})
        </a>
        <Link href="/government" className="lr-btn lr-btn-sm">
          Government overview
        </Link>
        <Link href="/assembly/accountability" className="lr-btn lr-btn-sm">
          Accountability
        </Link>
      </nav>

      <section className="lr-card lr-card-pad" aria-labelledby="cabinet-heading">
        <div className="lr-row">
          <div>
            <h2 id="cabinet-heading" className="lr-section-title">
              Cabinet
            </h2>
            <p className="lr-meta mt-1">
              The President appoints and removes ministers. Each minister leads one department of
              state and answers to the President and the Assembly.
            </p>
          </div>
          <span className="lr-status shrink-0">
            {occupiedSeats.length} of {model.ministers.length} filled
          </span>
        </div>

        {model.viewer.isPresident ? (
          <form
            className="mt-4 rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void act({ action: "appoint_minister", positionId, nppId });
            }}
          >
            <h3 className="text-sm font-semibold">Appoint a minister</h3>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <label className="text-sm">
                <span className="block font-medium">Ministry</span>
                <select
                  value={positionId}
                  onChange={(event) => setPositionId(event.target.value)}
                  className="lr-input mt-1 w-full"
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
                <span className="block font-medium">Appointee</span>
                <select
                  value={nppId}
                  onChange={(event) => setNppId(event.target.value)}
                  className="lr-input mt-1 w-full"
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
                  type="submit"
                  disabled={busy || !positionId || !nppId}
                  className="lr-btn lr-btn-primary lr-btn-sm w-full disabled:opacity-50"
                >
                  Appoint minister
                </button>
              </div>
            </div>
            {vacantSeats.length === 0 ? (
              <p className="lr-meta mt-2 text-xs">
                Every portfolio is filled. Remove a minister before making a new appointment.
              </p>
            ) : null}
          </form>
        ) : null}

        {model.ministers.length === 0 ? (
          <p className="lr-meta mt-3 text-sm">No ministries are recorded.</p>
        ) : (
          <div className="lr-table-wrap mt-4">
            <table className="lr-table">
              <thead>
                <tr>
                  <th scope="col">Ministry</th>
                  <th scope="col">Minister</th>
                  <th scope="col">Party</th>
                  <th scope="col">Status</th>
                  {model.viewer.isPresident ? <th scope="col" /> : null}
                </tr>
              </thead>
              <tbody>
                {model.ministers.map((seat) => (
                  <tr key={seat.positionId}>
                    <th scope="row">{seat.positionName}</th>
                    <td>
                      {seat.holderName ? (
                        <span className="font-medium">{seat.holderName}</span>
                      ) : (
                        <span className="text-[var(--lr-muted)]">Vacant</span>
                      )}
                    </td>
                    <td>{seat.party ?? "Independent"}</td>
                    <td>
                      {seat.holderName ? (
                        <span className="lr-status lr-status-accent">Filled</span>
                      ) : (
                        <span className="lr-status">Vacant</span>
                      )}
                    </td>
                    {model.viewer.isPresident ? (
                      <td className="text-right">
                        {seat.holderName ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void act({
                                action: "remove_minister",
                                positionId: seat.positionId,
                              })
                            }
                            className="lr-btn lr-btn-sm disabled:opacity-50"
                          >
                            Remove
                          </button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/budget" className="lr-btn lr-btn-sm">
            Federal budget
          </Link>
          <Link href="/assembly/accountability" className="lr-btn lr-btn-sm">
            Ministerial censure
          </Link>
          <Link href="/government" className="lr-btn lr-btn-sm">
            Government overview
          </Link>
        </div>
      </section>

      <section aria-labelledby="regulations-heading" className="space-y-3">
        <div className="lr-row">
          <div>
            <h2 id="regulations-heading" className="lr-section-title">
              Executive regulations
            </h2>
            <p className="lr-meta mt-1">
              Regulations and directives issued by the President or a minister. The Assembly may
              review and annul them under the Constitution.
            </p>
          </div>
          <span className="lr-status shrink-0">{model.regulations.length} instruments</span>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="space-y-3">
            {model.regulations.length === 0 ? (
              <div className="lr-empty">No executive regulations are on record.</div>
            ) : (
              model.regulations.map((row) => (
                <article key={row.id} className="lr-card lr-card-pad">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="lr-label">
                        {KIND_LABELS[row.kind] ?? plain(row.kind)} · {row.issuerName} ·{" "}
                        {row.issuedDate}
                      </p>
                      <h3 className="mt-1 text-[1.02rem] font-semibold">{row.title}</h3>
                    </div>
                    <span
                      className={`lr-status shrink-0 ${
                        row.status === "under_review"
                          ? "lr-status-warning"
                          : row.status === "annulled"
                            ? "lr-status-negative"
                            : "lr-status-accent"
                      }`}
                    >
                      {plain(row.status)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed">{row.text}</p>
                  <p className="lr-meta mt-2 text-xs">Legal basis: {row.legalBasis}</p>
                  {row.status === "under_review" ? (
                    <>
                      <VoteBar
                        forSeats={row.seatsFor}
                        againstSeats={row.seatsAgainst}
                        abstainSeats={row.seatsAbstain}
                        required={row.seatsRequired}
                        label={`Review of ${row.title}`}
                      />
                      <p className="lr-meta mt-1 text-xs">
                        Review closes {row.reviewEndsDate ?? "when the Assembly ballot ends"}.
                      </p>
                      {model.viewer.isAssemblyMember && !row.viewerVoted ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {(
                            [
                              ["annul", "Vote to annul"],
                              ["uphold", "Vote to uphold"],
                              ["abstain", "Abstain"],
                            ] as const
                          ).map(([choice, text]) => (
                            <button
                              key={choice}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void act({
                                  action: "vote_regulation",
                                  regulationId: row.id,
                                  choice,
                                })
                              }
                              className="lr-btn lr-btn-sm disabled:opacity-50"
                            >
                              {text}
                            </button>
                          ))}
                        </div>
                      ) : model.viewer.isAssemblyMember && row.viewerVoted ? (
                        <p className="lr-meta mt-2 text-xs">Your review vote is recorded.</p>
                      ) : null}
                    </>
                  ) : null}
                </article>
              ))
            )}
          </div>

          <aside className="space-y-3">
            {model.viewer.isPresident ? (
              <form
                className="lr-card lr-card-pad"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act({
                    action: "issue_regulation",
                    kind: regKind,
                    title: regTitle,
                    text: regText,
                    legalBasis: regBasis,
                    scope: regScope,
                  });
                }}
              >
                <h3 className="text-sm font-semibold">Issue a regulation or directive</h3>
                <div className="mt-3 grid gap-3">
                  <label className="text-sm">
                    <span className="block font-medium">Instrument</span>
                    <select
                      value={regKind}
                      onChange={(event) => setRegKind(event.target.value)}
                      className="lr-input mt-1 w-full"
                    >
                      {Object.entries(KIND_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm">
                    <span className="block font-medium">Scope</span>
                    <select
                      value={regScope}
                      onChange={(event) => setRegScope(event.target.value)}
                      className="lr-input mt-1 w-full"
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
                    <span className="block font-medium">Legal basis</span>
                    <input
                      value={regBasis}
                      onChange={(event) => setRegBasis(event.target.value)}
                      maxLength={200}
                      className="lr-input mt-1 w-full"
                    />
                  </label>
                  <label className="text-sm">
                    <span className="block font-medium">Title</span>
                    <input
                      value={regTitle}
                      onChange={(event) => setRegTitle(event.target.value)}
                      maxLength={160}
                      className="lr-input mt-1 w-full"
                    />
                  </label>
                  <label className="text-sm">
                    <span className="block font-medium">Text</span>
                    <textarea
                      value={regText}
                      onChange={(event) => setRegText(event.target.value)}
                      maxLength={1200}
                      rows={4}
                      className="lr-input mt-1 w-full"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy || !regTitle.trim() || !regText.trim() || !regBasis.trim()}
                    className="lr-btn lr-btn-primary lr-btn-sm w-full disabled:opacity-50"
                  >
                    Issue instrument
                  </button>
                </div>
              </form>
            ) : (
              <div className="lr-card lr-card-pad">
                <p className="lr-label">Issuing instruments</p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                  Only the sitting President or a minister acting within a lawful delegation may
                  issue a regulation or directive.
                </p>
                <Link
                  href="/government/executive"
                  className="lr-link mt-3 inline-block text-xs font-semibold"
                >
                  About executive powers
                </Link>
              </div>
            )}
            <div className="lr-card lr-card-pad">
              <p className="lr-label">How review works</p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                A regulation under review can be annulled by the National Assembly. A directive
                records the President&apos;s instructions to the administration.
              </p>
            </div>
          </aside>
        </div>
      </section>

      <section aria-labelledby="treaties-heading" className="space-y-3">
        <div className="lr-row">
          <div>
            <h2 id="treaties-heading" className="lr-section-title">
              Treaties
            </h2>
            <p className="lr-meta mt-1">
              The President proposes treaties. The National Assembly votes to ratify or reject them.
            </p>
          </div>
          <span className="lr-status shrink-0">{model.treaties.length} treaties</span>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="space-y-3">
            {model.treaties.length === 0 ? (
              <div className="lr-empty">No treaties are on record.</div>
            ) : (
              model.treaties.map((row) => (
                <article key={row.id} className="lr-card lr-card-pad">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="lr-label">
                        {row.partner} ·{" "}
                        {TREATY_CATEGORY_LABELS[row.category] ?? plain(row.category)} · proposed by{" "}
                        {row.proposedByName} on turn {row.proposedTurn}
                      </p>
                      <h3 className="mt-1 text-[1.02rem] font-semibold">{row.title}</h3>
                    </div>
                    <span
                      className={`lr-status shrink-0 ${
                        row.status === "voting" ? "lr-status-warning" : "lr-status-accent"
                      }`}
                    >
                      {plain(row.status)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed">{row.summary}</p>
                  {row.status === "voting" ? (
                    <>
                      <VoteBar
                        forSeats={row.seatsFor}
                        againstSeats={row.seatsAgainst}
                        abstainSeats={row.seatsAbstain}
                        required={row.seatsRequired}
                        label={`Ratification of ${row.title}`}
                      />
                      <p className="lr-meta mt-1 text-xs">
                        Voting closes on turn {row.votingEndsTurn ?? "unknown"}.
                      </p>
                      {model.viewer.isAssemblyMember && !row.viewerVoted ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {(
                            [
                              ["ratify", "Vote to ratify"],
                              ["reject", "Vote to reject"],
                              ["abstain", "Abstain"],
                            ] as const
                          ).map(([choice, text]) => (
                            <button
                              key={choice}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void act({ action: "vote_treaty", treatyId: row.id, choice })
                              }
                              className="lr-btn lr-btn-sm disabled:opacity-50"
                            >
                              {text}
                            </button>
                          ))}
                        </div>
                      ) : model.viewer.isAssemblyMember && row.viewerVoted ? (
                        <p className="lr-meta mt-2 text-xs">Your treaty vote is recorded.</p>
                      ) : null}
                    </>
                  ) : null}
                </article>
              ))
            )}
          </div>

          <aside className="space-y-3">
            {model.viewer.isPresident ? (
              <form
                className="lr-card lr-card-pad"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act({
                    action: "propose_treaty",
                    title: treatyTitle,
                    summary: treatySummary,
                    partner: treatyPartner,
                    category: treatyCategory,
                  });
                }}
              >
                <h3 className="text-sm font-semibold">Propose a treaty for Assembly review</h3>
                <div className="mt-3 grid gap-3">
                  <label className="text-sm">
                    <span className="block font-medium">Title</span>
                    <input
                      value={treatyTitle}
                      onChange={(event) => setTreatyTitle(event.target.value)}
                      maxLength={160}
                      className="lr-input mt-1 w-full"
                    />
                  </label>
                  <label className="text-sm">
                    <span className="block font-medium">Partner</span>
                    <input
                      value={treatyPartner}
                      onChange={(event) => setTreatyPartner(event.target.value)}
                      maxLength={160}
                      className="lr-input mt-1 w-full"
                    />
                  </label>
                  <label className="text-sm">
                    <span className="block font-medium">Category</span>
                    <select
                      value={treatyCategory}
                      onChange={(event) => setTreatyCategory(event.target.value)}
                      className="lr-input mt-1 w-full"
                    >
                      <option value="cooperation">Cooperation</option>
                      <option value="trade">Trade</option>
                      <option value="defence">Defence</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label className="text-sm">
                    <span className="block font-medium">Summary</span>
                    <textarea
                      value={treatySummary}
                      onChange={(event) => setTreatySummary(event.target.value)}
                      maxLength={1200}
                      rows={3}
                      className="lr-input mt-1 w-full"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={
                      busy || !treatyTitle.trim() || !treatyPartner.trim() || !treatySummary.trim()
                    }
                    className="lr-btn lr-btn-primary lr-btn-sm w-full disabled:opacity-50"
                  >
                    Propose treaty
                  </button>
                </div>
              </form>
            ) : (
              <div className="lr-card lr-card-pad">
                <p className="lr-label">Treaty powers</p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                  The President negotiates and proposes treaties. Assembly members vote on
                  ratification when a treaty is open.
                </p>
                <Link
                  href="/constitution"
                  className="lr-link mt-3 inline-block text-xs font-semibold"
                >
                  Read the Constitution
                </Link>
              </div>
            )}
          </aside>
        </div>
      </section>
    </section>
  );
}
