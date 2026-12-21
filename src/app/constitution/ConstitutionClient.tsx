"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  TerenaAmendmentSubjectView,
  TerenaConstitutionalProposal,
  TerenaConstitutionalState,
} from "@/lib/countries/ter/rules/constitutionalAmendments";
import type { ConstitutionalOrderState } from "@/lib/countries/ter/rules/constitutionalOrder";

type Clause = { id: string; number: string; text: string; amendment_difficulty?: string };
type Section = { id: string; number: string; title: string; clauses: Clause[] };
type Article = { id: string; number: string; title: string; sections: Section[] };
type ConstitutionDocument = { title: string; preamble: string; articles: Article[] };

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

const ORDER_LABELS: Array<{ key: keyof ConstitutionalOrderState; label: string }> = [
  { key: "amendmentProcess", label: "Amendment process" },
  { key: "entrenchment", label: "Entrenchment" },
  { key: "republicForm", label: "Form of the Republic" },
  { key: "presidentialElection", label: "Presidential election" },
  { key: "assemblyElection", label: "Assembly election" },
  { key: "presidentialTermLimit", label: "Presidential term limit" },
  { key: "assemblyTermYears", label: "Assembly term" },
  { key: "vetoOverrideFraction", label: "Veto override threshold" },
  { key: "executiveAuthority", label: "Executive authority" },
  { key: "cabinetFormation", label: "Cabinet formation" },
  { key: "judicialReview", label: "Judicial review" },
  { key: "courtTermYears", label: "Constitutional Court term" },
  { key: "provincialCompetence", label: "Provincial competence" },
  { key: "localGovernment", label: "Local government" },
  { key: "emergencyPowers", label: "Emergency powers" },
  { key: "defenseControl", label: "Defense control" },
  { key: "treatyApproval", label: "Treaty approval" },
  { key: "citizenshipGuard", label: "Citizenship" },
  { key: "partySystem", label: "Party system" },
  { key: "pressFreedom", label: "Press freedom" },
  { key: "civilLiberties", label: "Civil liberties" },
];

function pretty(value: unknown, key: keyof ConstitutionalOrderState): string {
  if (key === "presidentialTermLimit" && typeof value === "number") {
    return value === 0 ? "No limit" : `${value} elected ${value === 1 ? "term" : "terms"}`;
  }
  if (key === "assemblyTermYears" || key === "courtTermYears") {
    return typeof value === "number" ? `${value} years` : "Not recorded";
  }
  if (key === "vetoOverrideFraction" && typeof value === "number") {
    return `${Math.round(value * 100)} percent of the 420 authorized Assembly seats`;
  }
  if (typeof value !== "string") return "Not recorded";
  return value.replaceAll("_", " ");
}

function statusLabel(status: TerenaConstitutionalProposal["status"]): string {
  if (status === "assembly_voting") return "Assembly ballot open";
  if (status === "pending_provincial") return "Awaiting provincial ratification";
  if (status === "ratified") return "Ratified";
  return "Failed";
}

function operativeAlternative(
  subject: TerenaAmendmentSubjectView,
  order: ConstitutionalOrderState
) {
  const operativeText = order.clauseTexts[subject.targetClauseId];
  if (operativeText) {
    const match = subject.alternatives.find((alt) => alt.proposedClauseText === operativeText);
    if (match) return match;
  }
  return subject.alternatives.find((alt) => alt.isFounding) ?? null;
}

export function ConstitutionClient({
  document,
  subjects,
  order,
  initialState,
  systemName,
  effectiveDate,
  gameTurn,
  worldLabel,
  canVote,
  canResolve,
  isSignedIn,
}: {
  document: ConstitutionDocument;
  subjects: readonly TerenaAmendmentSubjectView[];
  order: ConstitutionalOrderState;
  initialState: TerenaConstitutionalState;
  systemName: string;
  effectiveDate: string;
  gameTurn: number | null;
  worldLabel: string | null;
  canVote: boolean;
  canResolve: boolean;
  isSignedIn: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"text" | "amendments" | "proposals">("text");
  const [articleId, setArticleId] = useState(document.articles[0]?.id ?? "ARTICLE_I");
  const [query, setQuery] = useState("");
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const [state, setState] = useState<TerenaConstitutionalState>(initialState);
  const [liveOrder, setLiveOrder] = useState<ConstitutionalOrderState>(order);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const article = document.articles.find((row) => row.id === articleId) ?? document.articles[0];
  const articleIndex = document.articles.findIndex((row) => row.id === article?.id);
  const articleNumber = ROMAN[articleIndex] ?? article?.number;
  const articleSubjects = subjects.filter((subject) => subject.articleId === articleId);

  const foundingCount = subjects.reduce(
    (sum, subject) => sum + subject.alternatives.filter((alt) => alt.isFounding).length,
    0
  );
  const selectableCount = subjects.reduce(
    (sum, subject) => sum + subject.alternatives.filter((alt) => alt.selectable).length,
    0
  );
  const unsupportedCount = subjects.reduce(
    (sum, subject) =>
      sum + subject.alternatives.filter((alt) => !alt.isFounding && !alt.selectable).length,
    0
  );
  const ratified = state.ratified;
  const proposals = state.proposals;

  const searchIds = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return null;
    return new Set(
      document.articles
        .filter(
          (row) =>
            row.title.toLowerCase().includes(needle) ||
            row.number.toLowerCase().includes(needle) ||
            row.sections.some(
              (section) =>
                section.title.toLowerCase().includes(needle) ||
                section.clauses.some((clause) => clause.text.toLowerCase().includes(needle))
            )
        )
        .map((row) => row.id)
    );
  }, [document, query]);

  const visibleArticles = document.articles.filter((row) => !searchIds || searchIds.has(row.id));

  async function submit(
    key: string,
    body: Record<string, unknown>,
    successText: string
  ): Promise<void> {
    if (busy) return;
    setBusy(key);
    setNotice(null);
    try {
      const res = await fetch("/api/country/ter/constitution/proposal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setNotice({ tone: "error", text: payload.error ?? "The action could not be completed." });
        return;
      }
      setNotice({ tone: "success", text: successText });
      const refreshed = await fetch("/api/country/ter/constitution/proposal", {
        cache: "no-store",
      });
      if (refreshed.ok) {
        const model = (await refreshed.json()) as {
          state?: TerenaConstitutionalState;
          order?: ConstitutionalOrderState;
        };
        if (model.state) setState(model.state);
        if (model.order) setLiveOrder(model.order);
      }
      router.refresh();
    } catch {
      setNotice({
        tone: "error",
        text: "The request failed. Check your connection and try again.",
      });
    } finally {
      setBusy(null);
    }
  }

  const proposeSubject = (
    subject: TerenaAmendmentSubjectView,
    alternativeId: string,
    label: string
  ) =>
    submit(
      `propose:${subject.id}:${alternativeId}`,
      { action: "propose", subjectId: subject.id, alternativeId },
      `Proposal opened for ${subject.subject}: ${label}. The Assembly ballot is now open.`
    );

  const castVote = (proposalId: string, vote: "for" | "against" | "abstain") =>
    submit(
      `vote:${proposalId}:${vote}`,
      { action: "assembly_vote", proposalId, vote },
      `Vote recorded: ${vote}.`
    );

  const resolveAssembly = (proposalId: string) =>
    submit(
      `resolve:${proposalId}`,
      { action: "resolve_assembly", proposalId },
      "Assembly ballot resolved under the current constitutional order."
    );

  const tabButton = (id: typeof tab, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className="lr-tab"
    >
      {label}
    </button>
  );

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">
                Supreme law · {systemName} · Effective {effectiveDate}
              </p>
              <h1 className="lr-title mt-1">{document.title}</h1>
              <p className="lr-lede mt-2 italic">{document.preamble}</p>
            </div>
            <dl className="grid shrink-0 grid-cols-3 gap-5 border-t border-[var(--lr-divider)] pt-4 text-center md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <div>
                <dt className="lr-label">Founding arrangements</dt>
                <dd className="mt-1 text-[1.5rem] font-semibold tabular-nums">{foundingCount}</dd>
              </div>
              <div>
                <dt className="lr-label">Selectable alternatives</dt>
                <dd className="mt-1 text-[1.5rem] font-semibold tabular-nums">{selectableCount}</dd>
              </div>
              <div>
                <dt className="lr-label">Unavailable alternatives</dt>
                <dd className="mt-1 text-[1.5rem] font-semibold tabular-nums">
                  {unsupportedCount}
                </dd>
              </div>
            </dl>
          </div>
          {worldLabel ? (
            <p className="lr-meta mt-4">
              Operative text as of {worldLabel}
              {gameTurn != null ? ` · Turn ${gameTurn}` : ""}
              {liveOrder.lastAmendedDate
                ? ` · Last amended ${liveOrder.lastAmendedDate}`
                : " · No ratified amendments"}
            </p>
          ) : null}
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="lr-tabs" role="tablist" aria-label="Constitutional browser sections">
            {tabButton("text", "Constitutional text")}
            {tabButton("amendments", `Amendment catalogue (${subjects.length})`)}
            {tabButton(
              "proposals",
              `Proposals and history (${proposals.length + ratified.length})`
            )}
          </div>
          {tab === "text" ? (
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search the Constitution"
              aria-label="Search the Constitution"
              className="lr-input !h-9 !min-h-0 sm:w-72"
            />
          ) : null}
        </div>

        {notice ? (
          <div
            role={notice.tone === "error" ? "alert" : "status"}
            className={`lr-alert mt-4 ${notice.tone === "error" ? "lr-alert-error" : "lr-alert-success"}`}
          >
            {notice.text}
          </div>
        ) : null}

        {tab === "text" ? (
          <div className="lr-split mt-5">
            <aside className="lr-card lr-card-pad order-2 lg:order-1">
              <p className="lr-label">Articles</p>
              <nav className="mt-2 space-y-0.5" aria-label="Constitution articles">
                {visibleArticles.map((row) => {
                  const index = document.articles.findIndex((item) => item.id === row.id);
                  const selected = row.id === articleId;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setArticleId(row.id)}
                      className={`flex w-full items-start gap-3 rounded px-2 py-2 text-left text-sm transition-colors ${
                        selected
                          ? "bg-[var(--lr-accent-soft)] font-semibold text-[var(--lr-accent-ink)]"
                          : "text-[var(--lr-muted)] hover:bg-[var(--lr-surface-subtle)] hover:text-[var(--lr-ink)]"
                      }`}
                    >
                      <span className="w-6 shrink-0 font-mono text-[0.72rem] font-semibold">
                        {ROMAN[index] ?? row.number}
                      </span>
                      <span className="leading-snug">{row.title}</span>
                    </button>
                  );
                })}
                {visibleArticles.length === 0 ? (
                  <p className="lr-meta py-3">No articles match that search.</p>
                ) : null}
              </nav>
            </aside>

            <article className="lr-card lr-card-pad order-1 lg:order-2">
              {article ? (
                <>
                  <p className="lr-kicker">Article {articleNumber}</p>
                  <h2 className="lr-title mt-1 !text-[1.75rem]">{article.title}</h2>
                  <div className="mt-5 space-y-7">
                    {article.sections.map((section) => (
                      <section key={section.id}>
                        <h3 className="text-[1.05rem] font-semibold">
                          Section {section.number}. {section.title}
                        </h3>
                        <ol className="mt-2.5 space-y-3">
                          {section.clauses.map((clause) => {
                            const amendedText = liveOrder.clauseTexts[clause.id];
                            const isAmended = Boolean(amendedText && amendedText !== clause.text);
                            const clauseHistory = ratified.filter(
                              (record) => record.targetClauseId === clause.id
                            );
                            return (
                              <li
                                key={clause.id}
                                className="grid grid-cols-[2rem_minmax(0,1fr)] gap-2 text-[0.94rem] leading-relaxed"
                              >
                                <span className="pt-0.5 font-mono text-xs text-[var(--lr-muted)]">
                                  {clause.number}.
                                </span>
                                <div>
                                  <p>{amendedText ?? clause.text}</p>
                                  {isAmended ? (
                                    <div className="mt-2 rounded border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] px-3 py-2 text-xs">
                                      <p className="font-semibold text-[var(--lr-accent-ink)]">
                                        Operative amendment
                                        {clauseHistory.length > 0
                                          ? ` · ratified ${clauseHistory[clauseHistory.length - 1].ratifiedDate} (Turn ${clauseHistory[clauseHistory.length - 1].ratifiedTurn})`
                                          : ""}
                                      </p>
                                      <p className="mt-1 text-[var(--lr-muted)]">
                                        Founding text: {clause.text}
                                      </p>
                                    </div>
                                  ) : null}
                                  {clauseHistory.length > 0 ? (
                                    <ul className="mt-1.5 space-y-0.5 text-xs text-[var(--lr-muted)]">
                                      {clauseHistory.map((record) => (
                                        <li key={record.proposalId}>
                                          {record.title} · ratified {record.ratifiedDate}
                                        </li>
                                      ))}
                                    </ul>
                                  ) : null}
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </section>
                    ))}
                  </div>

                  <div className="mt-8 border-t border-[var(--lr-divider)] pt-5">
                    <h3 className="lr-section-title">
                      {articleSubjects.length} amendable{" "}
                      {articleSubjects.length === 1 ? "subject" : "subjects"} in Article{" "}
                      {articleNumber}
                    </h3>
                    <div className="mt-3 divide-y divide-[var(--lr-divider)]">
                      {articleSubjects.map((subject) => {
                        const operative = operativeAlternative(subject, liveOrder);
                        const founding = subject.alternatives.find((alt) => alt.isFounding);
                        const selectable = subject.alternatives.filter((alt) => alt.selectable);
                        const unsupported = subject.alternatives.filter(
                          (alt) => !alt.isFounding && !alt.selectable
                        );
                        return (
                          <div key={subject.id} className="py-3 first:pt-0 last:pb-0">
                            <p className="text-sm font-semibold">{subject.subject}</p>
                            <dl className="mt-1.5 text-xs">
                              <div className="flex gap-2">
                                <dt className="w-24 shrink-0 text-[var(--lr-muted)]">In force</dt>
                                <dd>{operative?.label ?? "Founding text"}</dd>
                              </div>
                              <div className="mt-1 flex gap-2">
                                <dt className="w-24 shrink-0 text-[var(--lr-muted)]">Founding</dt>
                                <dd className="text-[var(--lr-muted)]">
                                  {founding?.label ?? "Founding text"}
                                </dd>
                              </div>
                            </dl>
                            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">
                              {selectable.length} selectable{" "}
                              {selectable.length === 1 ? "alternative" : "alternatives"}
                              {unsupported.length > 0
                                ? ` · ${unsupported.length} unavailable (no operative native enforcement)`
                                : ""}
                            </p>
                          </div>
                        );
                      })}
                      {articleSubjects.length === 0 ? (
                        <p className="lr-meta">
                          No amendment subjects are attached to this article.
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="lr-link mt-3 text-xs font-semibold"
                      onClick={() => setTab("amendments")}
                    >
                      Open the amendment catalogue
                    </button>
                  </div>
                </>
              ) : null}
            </article>
          </div>
        ) : null}

        {tab === "amendments" ? (
          <div className="mt-5 space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Amendment procedure in force</h2>
              <p className="mt-2 max-w-4xl text-sm leading-relaxed text-[var(--lr-muted)]">
                An amendment is proposed and voted in the National Assembly, then ratified by the
                provincial assemblies where the current order requires it. The President has no
                amendment veto. A ratified amendment governs future elections, appointments and
                proceedings; it does not remove sitting officeholders. Alternatives marked
                unavailable are not playable and cannot be proposed. Partially operative
                alternatives are enforced only where native institutional hooks exist, as noted on
                each alternative.
              </p>
              <dl className="mt-4 grid gap-x-8 sm:grid-cols-2">
                {ORDER_LABELS.map((entry) => (
                  <div key={entry.key} className="lr-kv">
                    <dt>{entry.label}</dt>
                    <dd>{pretty(liveOrder[entry.key], entry.key)}</dd>
                  </div>
                ))}
              </dl>
              {!canVote ? (
                <div className="lr-alert mt-4">
                  {isSignedIn
                    ? "Only sitting members of the National Assembly may propose or vote on constitutional amendments. You can read the full catalogue and every proposal here."
                    : "Sign in with a sitting Assembly member to propose or vote on amendments. Public browsing shows the full catalogue and record."}
                </div>
              ) : (
                <div className="lr-alert lr-alert-success mt-4">
                  You hold a seat in the National Assembly. Select a proposal button on any
                  selectable alternative below to open an Assembly ballot.
                </div>
              )}
            </section>

            <div className="space-y-4">
              {document.articles.map((row) => {
                const subjectsInArticle = subjects.filter(
                  (subject) => subject.articleId === row.id
                );
                if (subjectsInArticle.length === 0) return null;
                const index = document.articles.findIndex((item) => item.id === row.id);
                return (
                  <section key={row.id} className="lr-card lr-card-pad">
                    <div className="lr-row">
                      <div>
                        <p className="lr-kicker">Article {ROMAN[index] ?? row.number}</p>
                        <h2 className="lr-section-title mt-0.5">{row.title}</h2>
                      </div>
                      <button
                        type="button"
                        className="lr-link text-xs font-semibold"
                        onClick={() => {
                          setArticleId(row.id);
                          setTab("text");
                        }}
                      >
                        Read article
                      </button>
                    </div>
                    <div className="mt-3 divide-y divide-[var(--lr-divider)]">
                      {subjectsInArticle.map((subject) => {
                        const open = openSubject === subject.id;
                        const founding = subject.alternatives.find((alt) => alt.isFounding);
                        const operative = operativeAlternative(subject, liveOrder);
                        const options = subject.alternatives.filter((alt) => !alt.isFounding);
                        return (
                          <div key={subject.id} className="py-3 first:pt-0 last:pb-0">
                            <button
                              type="button"
                              className="flex w-full items-start justify-between gap-4 text-left"
                              aria-expanded={open}
                              onClick={() => setOpenSubject(open ? null : subject.id)}
                            >
                              <span>
                                <span className="block text-sm font-semibold">
                                  {subject.subject}
                                </span>
                                <span className="mt-0.5 block text-xs text-[var(--lr-muted)]">
                                  In force: {operative?.label ?? "Founding text"} · {options.length}{" "}
                                  alternatives
                                </span>
                              </span>
                              <span className="mt-0.5 shrink-0 text-xs font-semibold text-[var(--lr-accent-ink)]">
                                {open ? "Close" : "View options"}
                              </span>
                            </button>
                            {open ? (
                              <div className="mt-3 space-y-2.5">
                                {founding ? (
                                  <div className="rounded border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] p-3">
                                    <span className="lr-status">Founding arrangement</span>
                                    <p className="mt-2 text-sm font-semibold">{founding.label}</p>
                                    <p className="mt-1 text-xs leading-relaxed text-[var(--lr-muted)]">
                                      {founding.proposedClauseText}
                                    </p>
                                  </div>
                                ) : null}
                                {options.map((alt) => {
                                  const isOperative = operative?.id === alt.id;
                                  return (
                                    <div
                                      key={alt.id}
                                      className="rounded border border-[var(--lr-divider)] p-3"
                                    >
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span
                                          className={`lr-status ${
                                            alt.selectable
                                              ? "lr-status-accent"
                                              : "lr-status-warning"
                                          }`}
                                        >
                                          {isOperative
                                            ? "In force"
                                            : alt.selectable
                                              ? alt.enforcement === "partially_operative"
                                                ? "Partially operative alternative"
                                                : "Selectable alternative"
                                              : "Not available in native gameplay"}
                                        </span>
                                        {alt.orderPatch &&
                                        Object.keys(alt.orderPatch).length > 0 ? (
                                          <span className="text-xs text-[var(--lr-muted)]">
                                            Changes:{" "}
                                            {Object.entries(alt.orderPatch)
                                              .filter(([, value]) => value !== undefined)
                                              .map(([key, value]) => {
                                                const orderKey =
                                                  key as keyof ConstitutionalOrderState;
                                                const label =
                                                  ORDER_LABELS.find(
                                                    (entry) => entry.key === orderKey
                                                  )?.label ?? key.replaceAll("_", " ");
                                                return `${label}: ${pretty(value, orderKey)}`;
                                              })
                                              .join("; ")}
                                          </span>
                                        ) : null}
                                      </div>
                                      <p className="mt-2 text-sm font-semibold">{alt.label}</p>
                                      <p className="mt-1 text-xs leading-relaxed text-[var(--lr-muted)]">
                                        {alt.proposedClauseText}
                                      </p>
                                      {alt.mechanicalEffects.length > 0 ? (
                                        <ul className="mt-2 list-inside list-disc space-y-0.5 text-xs text-[var(--lr-muted)]">
                                          {alt.mechanicalEffects.map((effect, i) => (
                                            <li key={i}>{effect}</li>
                                          ))}
                                        </ul>
                                      ) : null}
                                      {!alt.selectable ? (
                                        <p className="mt-2 text-xs text-[var(--lr-warning)]">
                                          {alt.unavailableReason ??
                                            "Not available in native gameplay."}
                                        </p>
                                      ) : alt.enforcement === "partially_operative" &&
                                        alt.enforcementNote ? (
                                        <p className="mt-2 text-xs text-[var(--lr-muted)]">
                                          Partial enforcement: {alt.enforcementNote}
                                        </p>
                                      ) : null}
                                      {alt.selectable && canVote ? (
                                        <button
                                          type="button"
                                          className="lr-btn lr-btn-primary lr-btn-sm mt-3"
                                          disabled={busy !== null || isOperative}
                                          onClick={() => proposeSubject(subject, alt.id, alt.label)}
                                        >
                                          {busy === `propose:${subject.id}:${alt.id}`
                                            ? "Opening proposal..."
                                            : isOperative
                                              ? "Already in force"
                                              : "Propose this alternative"}
                                        </button>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        ) : null}

        {tab === "proposals" ? (
          <div className="mt-5 space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Amendment proposals</h2>
              {proposals.length === 0 ? (
                <div className="lr-empty mt-3">
                  No constitutional amendment has been proposed in this world. Sitting Assembly
                  members can open a proposal from the amendment catalogue.
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {[...proposals].reverse().map((proposal) => (
                    <article
                      key={proposal.id}
                      className="rounded border border-[var(--lr-divider)] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="lr-label">{proposal.articleId.replaceAll("_", " ")}</p>
                          <h3 className="mt-0.5 text-[1.02rem] font-semibold">{proposal.title}</h3>
                        </div>
                        <span className="lr-status lr-status-accent">
                          {statusLabel(proposal.status)}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed">{proposal.clauseText}</p>
                      <div className="mt-2 rounded bg-[var(--lr-surface-subtle)] px-3 py-2 text-xs text-[var(--lr-muted)]">
                        Prior clause: {proposal.priorClauseText}
                      </div>
                      <dl className="mt-3 grid gap-x-8 text-sm sm:grid-cols-2">
                        <div className="lr-kv">
                          <dt>Assembly support</dt>
                          <dd>
                            {proposal.assemblyForSeats} for · {proposal.assemblyAgainstSeats}{" "}
                            against
                          </dd>
                        </div>
                        <div className="lr-kv">
                          <dt>Seats required</dt>
                          <dd>{proposal.assemblySeatsRequired}</dd>
                        </div>
                        <div className="lr-kv">
                          <dt>Assembly ballot</dt>
                          <dd>
                            Opened turn {proposal.createdTurn}, closes turn{" "}
                            {proposal.assemblyClosesTurn}
                          </dd>
                        </div>
                        <div className="lr-kv">
                          <dt>Provincial ratification</dt>
                          <dd>
                            {proposal.provincialYes.length} yes · {proposal.provincialNo.length} no{" "}
                            ({proposal.provincesRequired} required)
                          </dd>
                        </div>
                      </dl>
                      {proposal.status === "assembly_voting" && canVote ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {(["for", "against", "abstain"] as const).map((vote) => (
                            <button
                              key={vote}
                              type="button"
                              className={`lr-btn lr-btn-sm ${vote === "for" ? "lr-btn-primary" : ""}`}
                              disabled={busy !== null}
                              onClick={() => castVote(proposal.id, vote)}
                            >
                              {busy === `vote:${proposal.id}:${vote}`
                                ? "Recording..."
                                : `Vote ${vote}`}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {proposal.status === "assembly_voting" && canResolve ? (
                        <button
                          type="button"
                          className="lr-btn lr-btn-sm mt-3"
                          disabled={busy !== null}
                          onClick={() => resolveAssembly(proposal.id)}
                        >
                          {busy === `resolve:${proposal.id}`
                            ? "Resolving..."
                            : "Resolve Assembly ballot"}
                        </button>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Ratified amendments</h2>
              {ratified.length === 0 ? (
                <div className="lr-empty mt-3">
                  No amendment has been ratified in this world. The founding arrangements remain the
                  operative text.
                </div>
              ) : (
                <div className="lr-table-wrap mt-3">
                  <table className="lr-table">
                    <thead>
                      <tr>
                        <th scope="col">Amendment</th>
                        <th scope="col">Article</th>
                        <th scope="col">Ratified</th>
                        <th scope="col">Turn</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...ratified].reverse().map((record) => (
                        <tr key={record.proposalId}>
                          <th scope="row">{record.title}</th>
                          <td>{record.articleId.replaceAll("_", " ")}</td>
                          <td>{record.ratifiedDate}</td>
                          <td className="tabular-nums">{record.ratifiedTurn}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Institutional record</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                Amendment proposals are decided by the Assembly and the provincial assemblies under
                the rules in force. The ordinary presidential assent process does not apply to
                constitutional amendments.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/country/ter/legislature" className="lr-btn lr-btn-sm">
                  Legislative record
                </Link>
                <Link href="/assembly" className="lr-btn lr-btn-sm">
                  National Assembly
                </Link>
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}
