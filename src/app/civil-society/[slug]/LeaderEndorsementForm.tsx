"use client";

import { useState } from "react";
import type { ProfileAction, ProfileResponse } from "./profileShared";

export function LeaderEndorsementForm({
  data,
  busy,
  postAction,
}: {
  data: ProfileResponse;
  busy: boolean;
  postAction: ProfileAction;
}) {
  const [endorseTarget, setEndorseTarget] = useState(
    data.candidateOptions[0]
      ? `${data.candidateOptions[0].targetKind}:${data.candidateOptions[0].targetId}`
      : ""
  );
  const [endorseStance, setEndorseStance] = useState<"support" | "oppose">("support");
  const [endorseNote, setEndorseNote] = useState("");

  return (
    <form
      className="rounded border border-[var(--lr-divider)] p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!endorseTarget) return;
        const [targetKind, targetId] = endorseTarget.split(":");
        const ok = await postAction(
          {
            action: "endorsement",
            targetKind,
            targetId,
            stance: endorseStance,
            note: endorseNote || undefined,
          },
          "Endorsement recorded."
        );
        if (ok) setEndorseNote("");
      }}
    >
      <h3 className="text-sm font-semibold">Candidate endorsement</h3>
      <p className="mt-1 text-xs text-[var(--lr-muted)]">
        An endorsement requires an active membership or a relationship score of at least 5.
      </p>
      {data.candidateOptions.length === 0 ? (
        <p className="mt-2 text-xs text-[var(--lr-muted)]">
          No candidate has earned an endorsement yet. Meet officials or recruit members first.
        </p>
      ) : (
        <>
          <label className="mt-2 block text-xs text-[var(--lr-muted)]">
            Candidate
            <select
              className="lr-select mt-1 w-full"
              value={endorseTarget}
              onChange={(event) => setEndorseTarget(event.target.value)}
            >
              {data.candidateOptions.map((candidate) => (
                <option
                  key={`${candidate.targetKind}:${candidate.targetId}`}
                  value={`${candidate.targetKind}:${candidate.targetId}`}
                >
                  {candidate.name} - {candidate.basis}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-2 block text-xs text-[var(--lr-muted)]">
            Position
            <select
              className="lr-select mt-1 w-full"
              value={endorseStance}
              onChange={(event) => setEndorseStance(event.target.value as "support" | "oppose")}
            >
              <option value="support">Support</option>
              <option value="oppose">Oppose</option>
            </select>
          </label>
          <label className="mt-2 block text-xs text-[var(--lr-muted)]">
            Note (optional)
            <input
              className="lr-input mt-1 w-full"
              value={endorseNote}
              maxLength={400}
              onChange={(event) => setEndorseNote(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="lr-btn lr-btn-primary lr-btn-sm mt-2"
            disabled={busy || !endorseTarget}
          >
            Record endorsement (1 action, 10 capacity)
          </button>
        </>
      )}
    </form>
  );
}
