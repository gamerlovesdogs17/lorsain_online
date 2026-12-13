"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const STORAGE_KEY = "lorsain-first-steps-dismissed";

export type FirstStep = {
  id: string;
  label: string;
  href: string;
  done: boolean;
};

type Props = {
  steps: FirstStep[];
  worldStatus?: "awaiting_launch" | "paused" | "running" | string | null;
};

export function FirstStepsChecklist({ steps, worldStatus }: Props) {
  const [dismissed, setDismissed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      setDismissed(false);
    }
    setReady(true);
  }, []);

  if (!ready) return null;
  const remaining = steps.filter((s) => !s.done);
  if (dismissed) {
    return (
      <p className="lo-muted" style={{ margin: "0 0 12px" }}>
        First-steps checklist hidden.{" "}
        <button
          type="button"
          className="lo-btn lo-btn-ghost lo-btn-compact"
          onClick={() => {
            try {
              localStorage.removeItem(STORAGE_KEY);
            } catch {
              /* ignore */
            }
            setDismissed(false);
          }}
        >
          Restore checklist
        </button>
      </p>
    );
  }

  if (remaining.length === 0) {
    return (
      <section className="lo-card lo-first-steps is-complete" style={{ marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 className="lo-agenda-heading" style={{ margin: 0 }}>
              First steps complete
            </h2>
            <p className="lo-muted" style={{ margin: "6px 0 0" }}>
              You are ready for ordinary political play
              {worldStatus === "awaiting_launch" || worldStatus === "paused"
                ? " once the world launches"
                : ""}
              .
            </p>
          </div>
          <button
            type="button"
            className="lo-btn lo-btn-ghost lo-btn-compact"
            onClick={() => {
              try {
                localStorage.setItem(STORAGE_KEY, "1");
              } catch {
                /* ignore */
              }
              setDismissed(true);
            }}
          >
            Dismiss
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="lo-card lo-first-steps" style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 className="lo-agenda-heading" style={{ margin: 0 }}>
            First steps
          </h2>
          <p className="lo-muted" style={{ margin: "6px 0 0" }}>
            {remaining.length} remaining · completion is detected automatically from your record
          </p>
        </div>
        <button
          type="button"
          className="lo-btn lo-btn-ghost lo-btn-compact"
          onClick={() => {
            try {
              localStorage.setItem(STORAGE_KEY, "1");
            } catch {
              /* ignore */
            }
            setDismissed(true);
          }}
        >
          Dismiss
        </button>
      </div>
      <ul className="lo-first-steps-list">
        {steps.map((s) => (
          <li key={s.id} data-done={s.done ? "true" : "false"}>
            <span className="lo-first-steps-mark" aria-hidden>
              {s.done ? "✓" : "○"}
            </span>
            {s.done ? (
              <span>{s.label}</span>
            ) : (
              <Link href={s.href}>{s.label}</Link>
            )}
          </li>
        ))}
      </ul>
      {worldStatus === "awaiting_launch" || worldStatus === "paused" ? (
        <p className="lo-muted" style={{ margin: "10px 0 0", fontSize: "0.82rem" }}>
          Before launch you can create your politician, set positions, join a party, explore, and
          prepare candidacies or leadership contests. Competitive ballots and calendar advancement
          wait until the world is running.{" "}
          <Link href="/help#paused-world">Paused-world guide</Link>
        </p>
      ) : null}
    </section>
  );
}
