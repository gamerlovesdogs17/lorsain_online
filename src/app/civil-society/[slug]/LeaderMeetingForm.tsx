"use client";

import { useState } from "react";
import type { ProfileAction, ProfileResponse } from "./profileShared";

export function LeaderMeetingForm({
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
  const [meetingTarget, setMeetingTarget] = useState("");
  const [meetingIssue, setMeetingIssue] = useState(priorityIssues[0]?.id ?? "");
  const [meetingNote, setMeetingNote] = useState("");

  return (
    <form
      className="rounded border border-[var(--lr-divider)] p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!meetingTarget) return;
        const [targetKind, targetId] = meetingTarget.split(":");
        const ok = await postAction(
          {
            action: "meeting",
            targetKind,
            targetId,
            issueId: meetingIssue || undefined,
            note: meetingNote || undefined,
          },
          "Meeting recorded and relationship updated."
        );
        if (ok) setMeetingNote("");
      }}
    >
      <h3 className="text-sm font-semibold">Meet an official</h3>
      {data.officialOptions.length === 0 ? (
        <p className="mt-1 text-xs text-[var(--lr-muted)]">
          No legislative contacts are available yet. Legislative sponsors and previous meetings
          create contacts.
        </p>
      ) : (
        <>
          <label className="mt-2 block text-xs text-[var(--lr-muted)]">
            Official
            <select
              className="lr-select mt-1 w-full"
              value={meetingTarget}
              onChange={(event) => setMeetingTarget(event.target.value)}
            >
              <option value="">Choose an official</option>
              {data.officialOptions.map((official) => (
                <option
                  key={`${official.targetKind}:${official.targetId}`}
                  value={`${official.targetKind}:${official.targetId}`}
                >
                  {official.name} ({official.role}, relationship{" "}
                  {official.relationshipScore >= 0 ? "+" : ""}
                  {official.relationshipScore})
                </option>
              ))}
            </select>
          </label>
          <label className="mt-2 block text-xs text-[var(--lr-muted)]">
            Issue
            <select
              className="lr-select mt-1 w-full"
              value={meetingIssue}
              onChange={(event) => setMeetingIssue(event.target.value)}
            >
              {priorityIssues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  {issue.label}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-2 block text-xs text-[var(--lr-muted)]">
            Note (optional)
            <input
              className="lr-input mt-1 w-full"
              value={meetingNote}
              maxLength={400}
              onChange={(event) => setMeetingNote(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="lr-btn lr-btn-primary lr-btn-sm mt-2"
            disabled={busy || !meetingTarget}
          >
            Request meeting (1 action, 6 capacity)
          </button>
        </>
      )}
    </form>
  );
}
