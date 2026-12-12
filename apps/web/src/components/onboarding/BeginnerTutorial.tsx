"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const STORAGE_KEY = "lorsain-tutorial-dismissed";

const STEPS = [
  {
    title: "Welcome to Terena",
    body: "Lorsain Online is a persistent multiplayer political simulation. You create a politician, join parties, contest elections, and shape the republic alongside other players.",
  },
  {
    title: "Your agenda is HQ",
    body: "Open Agenda for deadlines, open votes, messages, and your next race. The status strip shows the in-game date and your remaining political actions.",
  },
  {
    title: "Geography and parties",
    body: "Pick a home constituency on the map when you create or relocate. Explore parties for leadership, platforms, and membership before you commit.",
  },
  {
    title: "Elections",
    body: "National Assembly cycles open 48 constituency races at once. Use the electoral calendar and map to find your home race and follow filing deadlines.",
  },
  {
    title: "The chamber",
    body: "The National Assembly passes laws; the President heads the executive. Bills, cabinet, and the statute book are under Government in the navigation.",
  },
];

type Props = {
  /** Force open (e.g. Replay from help). */
  forceOpen?: boolean;
  /** Auto-show once for new players when not dismissed. */
  auto?: boolean;
};

export function BeginnerTutorial({ forceOpen = false, auto = false }: Props) {
  const [open, setOpen] = useState(forceOpen);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (forceOpen) {
      setOpen(true);
      setStep(0);
      return;
    }
    if (!auto) return;
    try {
      if (localStorage.getItem(STORAGE_KEY) === "1") return;
      setOpen(true);
    } catch {
      setOpen(true);
    }
  }, [forceOpen, auto]);

  function dismiss(permanent: boolean) {
    setOpen(false);
    if (permanent) {
      try {
        localStorage.setItem(STORAGE_KEY, "1");
      } catch {
        /* ignore */
      }
    }
  }

  if (!open) {
    return null;
  }

  const current = STEPS[step]!;
  const last = step >= STEPS.length - 1;

  return (
    <div className="lo-tutorial" role="dialog" aria-modal="true" aria-labelledby="lo-tutorial-title">
      <div className="lo-tutorial-backdrop" onClick={() => dismiss(false)} />
      <div className="lo-tutorial-card">
        <p className="lo-eyebrow">
          Tutorial · {step + 1} / {STEPS.length}
        </p>
        <h2 id="lo-tutorial-title">{current.title}</h2>
        <p>{current.body}</p>
        <div className="lo-tutorial-actions">
          {step > 0 ? (
            <button type="button" className="lo-btn lo-btn-ghost" onClick={() => setStep((s) => s - 1)}>
              Back
            </button>
          ) : (
            <button type="button" className="lo-btn lo-btn-ghost" onClick={() => dismiss(true)}>
              Skip
            </button>
          )}
          {!last ? (
            <button type="button" className="lo-btn lo-btn-primary" onClick={() => setStep((s) => s + 1)}>
              Next
            </button>
          ) : (
            <button
              type="button"
              className="lo-btn lo-btn-primary"
              onClick={() => dismiss(true)}
            >
              Start playing
            </button>
          )}
        </div>
        <p className="lo-field-hint" style={{ marginTop: 12 }}>
          Replay anytime from <Link href="/help">Help</Link>.
        </p>
      </div>
    </div>
  );
}

export function TutorialReplayButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="lo-btn lo-btn-primary"
        onClick={() => {
          try {
            localStorage.removeItem(STORAGE_KEY);
          } catch {
            /* ignore */
          }
          setOpen(true);
        }}
      >
        Replay beginner tutorial
      </button>
      {open ? <BeginnerTutorial forceOpen /> : null}
    </>
  );
}
