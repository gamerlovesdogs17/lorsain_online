"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { TerenaAmendmentSubjectView } from "@/lib/countries/ter/rules/constitutionalAmendments";

type Clause = { id: string; number: string; text: string; amendment_difficulty?: string };
type Section = { id: string; number: string; title: string; clauses: Clause[] };
type Article = { id: string; number: string; title: string; sections: Section[] };
type ConstitutionDocument = { title: string; preamble: string; articles: Article[] };

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export function ConstitutionClient({
  document,
  catalogue,
  systemName,
  effectiveDate,
}: {
  document: ConstitutionDocument;
  catalogue: readonly TerenaAmendmentSubjectView[];
  systemName: string;
  effectiveDate: string;
}) {
  const [tab, setTab] = useState<"text" | "amendments">("text");
  const [articleId, setArticleId] = useState(document.articles[0]?.id ?? "ARTICLE_I");
  const [query, setQuery] = useState("");
  const [openSubject, setOpenSubject] = useState<string | null>(null);

  const article = document.articles.find((row) => row.id === articleId) ?? document.articles[0];
  const articleNumber = ROMAN[document.articles.findIndex((row) => row.id === article?.id)] ?? article?.number;
  const subjects = catalogue.filter((subject) => subject.articleId === articleId);

  const foundingCount = catalogue.reduce((sum, subject) => sum + subject.alternatives.filter((alt) => alt.isFounding).length, 0);
  const selectableCount = catalogue.reduce((sum, subject) => sum + subject.alternatives.filter((alt) => alt.selectable).length, 0);
  const unsupportedCount = catalogue.reduce(
    (sum, subject) => sum + subject.alternatives.filter((alt) => !alt.isFounding && !alt.selectable).length,
    0
  );

  const searchResults = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return null;
    return document.articles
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
      .map((row) => row.id);
  }, [document, query]);

  const visibleArticles = document.articles.filter((row) => !searchResults || searchResults.includes(row.id));

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-banner lr-banner-pad">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="lr-eyebrow">Supreme law · {systemName} · Effective {effectiveDate}</p>
              <h1 className="mt-2 max-w-4xl font-[family-name:var(--font-fraunces)] text-[2.2rem] font-semibold leading-[1.08] text-[#f4f7fb] md:text-[3rem]">
                {document.title}
              </h1>
              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-[#c5d0e0] italic">
                {document.preamble}
              </p>
            </div>
            <div className="grid shrink-0 grid-cols-3 gap-4 border-t border-[#334a63] pt-4 text-center md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <div>
                <p className="lr-stat-value !text-[1.5rem] !text-white">{document.articles.length}</p>
                <p className="text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Articles</p>
              </div>
              <div>
                <p className="lr-stat-value !text-[1.5rem] !text-white">{catalogue.length}</p>
                <p className="text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Subjects</p>
              </div>
              <div>
                <p className="lr-stat-value !text-[1.5rem] !text-white">{selectableCount}</p>
                <p className="text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Operative</p>
              </div>
            </div>
          </div>
        </header>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-md border border-[var(--card-border)] bg-[var(--card)] p-1" role="tablist" aria-label="Constitutional browser sections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "text"}
              onClick={() => setTab("text")}
              className={`rounded px-4 py-1.5 text-xs font-semibold ${tab === "text" ? "bg-[#315f92] text-white" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}
            >
              Constitutional text
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "amendments"}
              onClick={() => setTab("amendments")}
              className={`rounded px-4 py-1.5 text-xs font-semibold ${tab === "amendments" ? "bg-[#315f92] text-white" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}
            >
              Amendment catalogue
            </button>
          </div>
          {tab === "text" ? (
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search the Constitution"
              aria-label="Search the Constitution"
              className="h-9 w-full rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 text-sm outline-none focus:border-[#6f9bc9] sm:w-72"
            />
          ) : (
            <Link href="/country/ter/legislature" className="lr-btn lr-btn-sm">Amendment proposals in the Assembly</Link>
          )}
        </div>

        {tab === "text" ? (
          <div className="lr-split mt-4">
            <aside className="lr-card lr-card-pad order-2 lg:order-1">
              <p className="lr-label">Articles</p>
              <nav className="mt-2 space-y-1" aria-label="Constitution articles">
                {visibleArticles.map((row) => {
                  const index = document.articles.findIndex((item) => item.id === row.id);
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setArticleId(row.id)}
                      className={`flex w-full items-start gap-3 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                        row.id === articleId ? "bg-[#1b2c43] text-[#f1e4bd]" : "text-[var(--muted)] hover:bg-[var(--card-muted)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      <span className="w-7 shrink-0 font-mono text-[0.7rem] font-semibold text-[#c9a227]">{ROMAN[index] ?? row.number}</span>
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
                  <p className="lr-eyebrow">Article {articleNumber}</p>
                  <h2 className="mt-1.5 font-[family-name:var(--font-fraunces)] text-[1.9rem] font-semibold leading-tight text-[var(--foreground)]">
                    {article.title}
                  </h2>
                  <div className="mt-5 space-y-7">
                    {article.sections.map((section) => (
                      <section key={section.id}>
                        <h3 className="font-[family-name:var(--font-fraunces)] text-[1.15rem] font-semibold text-[#c9a227]">
                          Section {section.number}. {section.title}
                        </h3>
                        <ol className="mt-2.5 space-y-3">
                          {section.clauses.map((clause) => (
                            <li key={clause.id} className="flex gap-3 text-[0.94rem] leading-relaxed text-[var(--foreground)]">
                              <span className="w-6 shrink-0 pt-0.5 font-mono text-xs text-[var(--muted)]">{clause.number}.</span>
                              <span>{clause.text}</span>
                            </li>
                          ))}
                        </ol>
                      </section>
                    ))}
                  </div>

                  <div className="mt-8 border-t border-[var(--card-border)] pt-5">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="lr-eyebrow">Amendment catalogue</p>
                        <h3 className="lr-section-title mt-1 !text-[1.15rem]">
                          {subjects.length} amendable subject{subjects.length === 1 ? "" : "s"} in Article {articleNumber}
                        </h3>
                      </div>
                      <button type="button" onClick={() => setTab("amendments")} className="lr-link text-xs font-semibold">
                        Open full catalogue →
                      </button>
                    </div>
                    <div className="mt-3 space-y-2">
                      {subjects.map((subject) => {
                        const founding = subject.alternatives.find((alt) => alt.isFounding);
                        const selectable = subject.alternatives.filter((alt) => alt.selectable);
                        const unsupported = subject.alternatives.filter((alt) => !alt.isFounding && !alt.selectable);
                        return (
                          <div key={subject.id} className="rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] px-3.5 py-3">
                            <p className="text-sm font-semibold">{subject.subject}</p>
                            <p className="mt-1 text-xs text-[var(--muted)]">
                              <span className="text-[#e8d5a3]">Founding:</span> {founding?.label ?? "Founding text"}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {selectable.length > 0 ? (
                                <span className="lr-pill lr-pill-gold">{selectable.length} operative alternative{selectable.length === 1 ? "" : "s"}</span>
                              ) : (
                                <span className="lr-pill">No operative alternatives yet</span>
                              )}
                              {unsupported.length > 0 ? <span className="lr-pill">{unsupported.length} not implemented</span> : null}
                            </div>
                          </div>
                        );
                      })}
                      {subjects.length === 0 ? (
                        <p className="lr-meta">No amendment subjects are attached to this article.</p>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : null}
            </article>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="lr-grid lr-grid-3">
              <div className="lr-card lr-card-pad lr-card-rule">
                <p className="lr-label">Founding arrangements</p>
                <p className="lr-stat-value mt-2">{foundingCount}</p>
                <p className="lr-meta mt-2">The baseline text. Never selectable as an amendment.</p>
              </div>
              <div className="lr-card lr-card-pad lr-card-rule">
                <p className="lr-label">Operative alternatives</p>
                <p className="lr-stat-value mt-2">{selectableCount}</p>
                <p className="lr-meta mt-2">Mechanically wired and enforceable through native institutions today.</p>
              </div>
              <div className="lr-card lr-card-pad lr-card-rule">
                <p className="lr-label">Not yet implemented</p>
                <p className="lr-stat-value mt-2">{unsupportedCount}</p>
                <p className="lr-meta mt-2">Listed for transparency. Native validation refuses these until their institution exists.</p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              An amendment is proposed and voted in the National Assembly, then ratified by the
              provincial assemblies where the current order requires it. The President has no
              amendment veto. Alternatives marked unavailable are not playable and cannot be proposed.
            </p>
            <div className="space-y-3">
              {document.articles.map((row) => {
                const articleSubjects = catalogue.filter((subject) => subject.articleId === row.id);
                if (articleSubjects.length === 0) return null;
                const index = document.articles.findIndex((item) => item.id === row.id);
                return (
                  <section key={row.id} className="lr-card lr-card-pad">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="lr-eyebrow">Article {ROMAN[index] ?? row.number}</p>
                        <h2 className="lr-section-title mt-1 !text-[1.2rem]">{row.title}</h2>
                      </div>
                      <button type="button" className="lr-link text-xs font-semibold" onClick={() => { setArticleId(row.id); setTab("text"); }}>
                        Read article →
                      </button>
                    </div>
                    <div className="mt-4 divide-y divide-[var(--card-border)]">
                      {articleSubjects.map((subject) => {
                        const open = openSubject === subject.id;
                        const founding = subject.alternatives.find((alt) => alt.isFounding);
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
                                <span className="block text-sm font-semibold text-[var(--foreground)]">{subject.subject}</span>
                                <span className="mt-1 block text-xs text-[var(--muted)]">Founding: {founding?.label ?? "Founding text"}</span>
                              </span>
                              <span className="mt-0.5 shrink-0 text-xs font-semibold text-[#c9a227]">{open ? "Close" : "View options"}</span>
                            </button>
                            {open ? (
                              <div className="mt-3 space-y-2.5">
                                {founding ? (
                                  <div className="rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] p-3">
                                    <span className="lr-pill lr-pill-gold">Founding arrangement</span>
                                    <p className="mt-2 text-sm font-semibold">{founding.label}</p>
                                    <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{founding.proposedClauseText}</p>
                                  </div>
                                ) : null}
                                {options.map((alt) => (
                                  <div
                                    key={alt.id}
                                    className={`rounded-md border p-3 ${
                                      alt.selectable
                                        ? "border-[#3d6b4e] bg-[#12241c]"
                                        : "border-[var(--card-border)] bg-[var(--card-muted)] opacity-80"
                                    }`}
                                  >
                                    <span className={`lr-pill ${alt.selectable ? "lr-pill-gold" : ""}`}>
                                      {alt.selectable ? "Operative alternative" : "Not available yet"}
                                    </span>
                                    <p className="mt-2 text-sm font-semibold">{alt.label}</p>
                                    <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{alt.proposedClauseText}</p>
                                    {alt.mechanicalEffects.length > 0 ? (
                                      <ul className="mt-2 list-inside list-disc space-y-0.5 text-xs text-[var(--muted)]">
                                        {alt.mechanicalEffects.map((effect, i) => <li key={i}>{effect}</li>)}
                                      </ul>
                                    ) : null}
                                    {!alt.selectable ? (
                                      <p className="mt-2 text-xs text-[#d9b471]">{alt.unavailableReason ?? "Not available in native gameplay."}</p>
                                    ) : null}
                                  </div>
                                ))}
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
        )}
      </div>
    </div>
  );
}
