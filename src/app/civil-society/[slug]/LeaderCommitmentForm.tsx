"use client";

import { useState } from "react";
import type { ProfileAction, ProfileResponse } from "./profileShared";

export function LeaderCommitmentForm({
  data,
  busy,
  postAction,
}: {
  data: ProfileResponse;
  busy: boolean;
  postAction: ProfileAction;
}) {
  const priorityIssues = data.organization.priorities.map((row) => ({
    id: row.issueId,
    label: row.name,
  }));
  const [commitTargetId, setCommitTargetId] = useState("");
  const [commitTargetName, setCommitTargetName] = useState("");
  const [commitIssue, setCommitIssue] = useState(priorityIssues[0]?.id ?? "");
  const [commitConditions, setCommitConditions] = useState("");

  return (
    <form
      className="mt-4 rounded border border-[var(--lr-divider)] p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const ok = await postAction(
          {
            action: "policy_commitment",
            targetId: commitTargetId || undefined,
            targetName:
              commitTargetName.trim() ||
              data.officialOptions.find((official) => official.targetId === commitTargetId)?.name ||
              "Government",
            issueId: commitIssue || undefined,
            conditions: commitConditions,
          },
          "Conditional policy commitment recorded."
        );
        if (ok) {
          setCommitConditions("");
          setCommitTargetName("");
        }
      }}
    >
      <h3 className="text-sm font-semibold">Negotiated policy commitment</h3>
      <p className="mt-1 text-xs text-[var(--lr-muted)]">
        Record the conditions attached to support. Commitments expire and can be reconsidered when
        conditions or the government change.
      </p>
      <div className="mt-2 grid gap-2 md:grid-cols-3">
        <label className="text-xs text-[var(--lr-muted)]">
          Official or institution (optional)
          <select
            className="lr-select mt-1 w-full"
            value={commitTargetId}
            onChange={(event) => {
              setCommitTargetId(event.target.value);
              const foundOfficial = data.officialOptions.find(
                (official) => official.targetId === event.target.value
              );
              if (foundOfficial) setCommitTargetName(foundOfficial.name);
            }}
          >
            <option value="">Government or public record</option>
            {data.officialOptions.map((official) => (
              <option
                key={`commit-${official.targetKind}:${official.targetId}`}
                value={official.targetId}
              >
                {official.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--lr-muted)]">
          Target name
          <input
            className="lr-input mt-1 w-full"
            value={commitTargetName}
            maxLength={120}
            placeholder="Official or institution"
            onChange={(event) => setCommitTargetName(event.target.value)}
          />
        </label>
        <label className="text-xs text-[var(--lr-muted)]">
          Issue
          <select
            className="lr-select mt-1 w-full"
            value={commitIssue}
            onChange={(event) => setCommitIssue(event.target.value)}
          >
            {priorityIssues.map((issue) => (
              <option key={issue.id} value={issue.id}>
                {issue.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="mt-2 block text-xs text-[var(--lr-muted)]">
        Conditions
        <textarea
          className="lr-textarea mt-1 min-h-16 w-full"
          value={commitConditions}
          minLength={10}
          maxLength={500}
          required
          onChange={(event) => setCommitConditions(event.target.value)}
        />
      </label>
      <button
        type="submit"
        className="lr-btn lr-btn-primary lr-btn-sm mt-2"
        disabled={busy || commitConditions.trim().length < 10}
      >
        Record commitment (1 action, 8 capacity)
      </button>
    </form>
  );
}
