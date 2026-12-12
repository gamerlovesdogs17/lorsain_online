"use client";

import { useMemo, useState } from "react";

type Clause = { id: string; number: string; text: string; amendment_difficulty?: string };
type Section = { id: string; number: string; title: string; clauses: Clause[] };
type Article = { id: string; number: string; title: string; sections: Section[] };
type Doc = { title: string; preamble: string; articles: Article[] };

export function ConstitutionBrowser({ document }: { document: Doc }) {
  const [q, setQ] = useState("");
  const [articleId, setArticleId] = useState<string | null>(document.articles[0]?.id ?? null);

  const filteredArticles = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return document.articles;
    return document.articles
      .map((a) => ({
        ...a,
        sections: a.sections
          .map((s) => ({
            ...s,
            clauses: s.clauses.filter(
              (c) =>
                c.text.toLowerCase().includes(needle) ||
                s.title.toLowerCase().includes(needle) ||
                a.title.toLowerCase().includes(needle),
            ),
          }))
          .filter((s) => s.clauses.length > 0),
      }))
      .filter((a) => a.sections.length > 0);
  }, [document.articles, q]);

  const active =
    filteredArticles.find((a) => a.id === articleId) ?? filteredArticles[0] ?? null;

  return (
    <div className="lo-assembly-layout">
      <aside className="lo-card">
        <label className="lo-field">
          <span>Search</span>
          <input className="lo-input" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 0" }}>
          {filteredArticles.map((a) => (
            <li key={a.id} style={{ marginBottom: 6 }}>
              <button
                type="button"
                className="lo-btn lo-btn-ghost"
                style={{ width: "100%", textAlign: "left" }}
                onClick={() => setArticleId(a.id)}
              >
                Article {a.number}. {a.title}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="lo-card">
        {active ? (
          <>
            <h2 style={{ fontSize: "1.15rem" }}>
              Article {active.number}. {active.title}
            </h2>
            {active.sections.map((s) => (
              <section key={s.id} style={{ marginTop: 16 }}>
                <h3 style={{ fontSize: "0.95rem" }}>
                  Section {s.number}. {s.title}
                </h3>
                {s.clauses.map((c) => (
                  <p key={c.id} style={{ fontSize: "0.9rem", lineHeight: 1.5 }}>
                    <strong>
                      Art. {active.number} §{s.number} cl. {c.number}.
                    </strong>{" "}
                    {c.text}
                  </p>
                ))}
              </section>
            ))}
          </>
        ) : (
          <p>No matching clauses.</p>
        )}
      </div>
    </div>
  );
}
