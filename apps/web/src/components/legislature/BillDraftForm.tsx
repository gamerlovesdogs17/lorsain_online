"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LEGISLATIVE_PROVISIONS,
  listProvisionCategories,
  proposalOptionsFor,
  foundingOptionId,
  legislativeProvisionOption,
} from "@lorsain/content/legislature";

type Selected = { provisionId: string; optionId: string; label: string; change: string; billTitle: string };

export function BillDraftForm({
  currentProvisionOptions = {},
}: {
  currentProvisionOptions?: Record<string, string>;
}) {
  const router = useRouter();
  const categories = useMemo(() => listProvisionCategories(), []);
  const [category, setCategory] = useState(categories[0] ?? "");
  const [selected, setSelected] = useState<Selected[]>([]);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const provisions = LEGISLATIVE_PROVISIONS.filter((p) => p.category === category);

  function addOption(provisionId: string, optionId: string) {
    const option = legislativeProvisionOption(provisionId, optionId);
    if (!option || option.founding) return;
    if (selected.some((s) => s.provisionId === provisionId)) {
      setSelected((prev) =>
        prev.map((s) =>
          s.provisionId === provisionId
            ? {
                provisionId,
                optionId,
                label: option.label,
                change: option.change,
                billTitle: option.billTitle,
              }
            : s,
        ),
      );
    } else {
      setSelected((prev) => [
        ...prev,
        {
          provisionId,
          optionId,
          label: option.label,
          change: option.change,
          billTitle: option.billTitle,
        },
      ]);
    }
    if (!title) setTitle(option.billTitle);
    if (!summary) setSummary(option.change);
  }

  async function submit() {
    setPending(true);
    setError(null);
    const res = await fetch("/api/assembly/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        summary,
        provisions: selected.map((s) => ({
          provisionId: s.provisionId,
          optionId: s.optionId,
          label: s.label,
          change: s.change,
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Could not introduce bill");
      return;
    }
    router.push(`/assembly/bills/${data.bill?.id ?? data.id}`);
  }

  return (
    <div className="lo-assembly-layout">
      <div className="lo-card">
        <label className="lo-field">
          <span>Category</span>
          <select className="lo-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        {provisions.map((p) => {
          const founding = foundingOptionId(p.id);
          const operativeId = currentProvisionOptions[p.id] ?? founding;
          const current = operativeId ? legislativeProvisionOption(p.id, operativeId) : null;
          const options = proposalOptionsFor(p.id);
          return (
            <section key={p.id} style={{ marginBottom: 16 }}>
              <h3 style={{ fontSize: "0.95rem" }}>{p.currentLawLabel}</h3>
              <p style={{ fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
                Current law: {current?.label ?? "Founding position"}
                {current?.change ? `. ${current.change}` : ""}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="lo-btn lo-btn-ghost"
                    style={{ textAlign: "left" }}
                    onClick={() => addOption(p.id, o.id)}
                  >
                    <strong>{o.label}</strong>
                    <div style={{ fontSize: "0.8rem" }}>{o.change}</div>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <div className="lo-card">
        <h2 style={{ fontSize: "1rem" }}>Draft</h2>
        {selected.length === 0 ? (
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Select one or more proposed changes.
          </p>
        ) : (
          <ul style={{ paddingLeft: 18 }}>
            {selected.map((s) => (
              <li key={s.provisionId}>
                {s.label}: {s.change}
              </li>
            ))}
          </ul>
        )}
        <label className="lo-field">
          <span>Title</span>
          <input className="lo-input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="lo-field">
          <span>Summary</span>
          <textarea className="lo-input" rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} />
        </label>
        <button
          type="button"
          className="lo-btn lo-btn-primary"
          disabled={pending || !title.trim() || selected.length === 0}
          onClick={submit}
        >
          Introduce bill
        </button>
        {error ? (
          <p className="lo-form-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
