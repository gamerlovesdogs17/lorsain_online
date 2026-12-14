"use client";

/**
 * Catalogue-driven ministerial directives desk (Phase 9I).
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MinisterialDirective } from "@lorsain/sim-core";

export function MinisterialDirectiveDesk({
  portfolioName,
  directives,
  enabled,
  governmentDomains = [],
}: {
  portfolioName: string;
  directives: MinisterialDirective[];
  enabled: boolean;
  governmentDomains?: string[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(directiveId: string) {
    setBusy(directiveId);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/commands/ministerial-directive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ directiveId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Directive failed");
        return;
      }
      const dirLabel =
        typeof data.directiveId === "string"
          ? data.directiveId.replaceAll("_", " ")
          : typeof data.directive === "string"
            ? data.directive
            : "Directive";
      const leverBit =
        typeof data.lever === "string" ? ` Lever “${data.lever.replaceAll("_", " ")}” updated.` : "";
      const apBit =
        typeof data.remainingActions === "number"
          ? ` ${data.remainingActions} actions remain this month.`
          : "";
      setMessage(
        typeof data.message === "string"
          ? data.message
          : `${dirLabel} issued for this portfolio.${leverBit}${apBit} Economic consequences appear over subsequent simulation months — not instantly.`,
      );
      router.refresh();
    } catch {
      setError("Network error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="lo-card" style={{ marginBottom: 16 }}>
      <p className="lo-eyebrow">Ministry desk</p>
      <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-serif)", fontSize: "1.15rem" }}>
        {portfolioName} directives
      </h2>
      <p className="lo-muted" style={{ marginTop: 0 }}>
        Catalogue actions map to Terena policy levers. Sign follows ministerial ideology.
        Government programme
        {governmentDomains.length ? `: ${governmentDomains.join(", ")}` : " not yet published"}.
      </p>
      {!enabled ? (
        <p className="lo-agenda-meta">Only the sitting minister may issue these directives.</p>
      ) : directives.length === 0 ? (
        <p className="lo-agenda-meta">No catalogue directives match this portfolio.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {directives.map((d) => (
            <li
              key={d.id}
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                justifyContent: "space-between",
                alignItems: "flex-start",
                padding: "10px 0",
                borderTop: "1px solid color-mix(in srgb, var(--lo-navy) 12%, transparent)",
              }}
            >
              <div style={{ flex: "1 1 200px" }}>
                <strong>{d.label}</strong>
                <p className="lo-muted" style={{ margin: "4px 0 0", fontSize: "0.85rem" }}>
                  {d.description} · {d.apCost} AP · {d.lever.replace(/_/g, " ")}
                </p>
              </div>
              <button
                type="button"
                className="lo-btn lo-btn-compact"
                disabled={Boolean(busy)}
                onClick={() => run(d.id)}
              >
                {busy === d.id ? "…" : "Issue"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="lo-muted" role="status">
          {message}
        </p>
      ) : null}
    </section>
  );
}
