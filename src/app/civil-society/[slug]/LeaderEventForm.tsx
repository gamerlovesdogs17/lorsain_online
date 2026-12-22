"use client";

import { useState } from "react";
import { EVENT_KINDS, type ProfileAction, type ProfileResponse } from "./profileShared";

export function LeaderEventForm({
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
  const [eventKind, setEventKind] = useState("petition");
  const [eventTitle, setEventTitle] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventIssue, setEventIssue] = useState(priorityIssues[0]?.id ?? "");
  const [eventDuration, setEventDuration] = useState("2");
  const [eventRegions, setEventRegions] = useState<string[]>([]);
  const [paidPromotion, setPaidPromotion] = useState(false);

  function toggleRegion(regionId: string) {
    setEventRegions((current) =>
      current.includes(regionId)
        ? current.filter((row) => row !== regionId)
        : current.length < 6
          ? [...current, regionId]
          : current
    );
  }

  return (
    <form
      className="mt-4 rounded border border-[var(--lr-divider)] p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const ok = await postAction(
          {
            action: "create_event",
            kind: eventKind,
            title: eventTitle,
            description: eventDescription,
            issueId: eventIssue || undefined,
            durationTurns: Number(eventDuration),
            regionIds: eventRegions.length > 0 ? eventRegions : undefined,
            paidPromotion,
          },
          "Civic event scheduled."
        );
        if (ok) {
          setEventTitle("");
          setEventDescription("");
          setPaidPromotion(false);
        }
      }}
    >
      <h3 className="text-sm font-semibold">Organize a civic event</h3>
      <p className="mt-1 text-xs text-[var(--lr-muted)]">
        Events cost organizing capacity and may need a permit under the operative civil liberties
        rules. A protest or campaign is only listed as happening after it is scheduled and
        processed.
      </p>
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        <label className="text-xs text-[var(--lr-muted)]">
          Event type
          <select
            className="lr-select mt-1 w-full"
            value={eventKind}
            onChange={(event) => setEventKind(event.target.value)}
          >
            {EVENT_KINDS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--lr-muted)]">
          Duration in turns
          <input
            className="lr-input mt-1 w-full"
            type="number"
            min={1}
            max={8}
            value={eventDuration}
            onChange={(event) => setEventDuration(event.target.value)}
          />
        </label>
        <label className="text-xs text-[var(--lr-muted)] md:col-span-2">
          Title
          <input
            className="lr-input mt-1 w-full"
            value={eventTitle}
            minLength={5}
            maxLength={140}
            required
            onChange={(event) => setEventTitle(event.target.value)}
          />
        </label>
        <label className="text-xs text-[var(--lr-muted)] md:col-span-2">
          Public description
          <textarea
            className="lr-textarea mt-1 min-h-16 w-full"
            value={eventDescription}
            maxLength={900}
            onChange={(event) => setEventDescription(event.target.value)}
          />
        </label>
        <label className="text-xs text-[var(--lr-muted)]">
          Issue
          <select
            className="lr-select mt-1 w-full"
            value={eventIssue}
            onChange={(event) => setEventIssue(event.target.value)}
          >
            {priorityIssues.map((issue) => (
              <option key={issue.id} value={issue.id}>
                {issue.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pt-5 text-xs">
          <input
            type="checkbox"
            checked={paidPromotion}
            onChange={(event) => setPaidPromotion(event.target.checked)}
          />
          Paid promotion from the organization treasury
        </label>
      </div>
      {data.regions.length > 0 ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-semibold">
            Target regions (optional, defaults to organization regions)
          </summary>
          <div className="mt-2 grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-3">
            {data.regions.map((region) => (
              <label key={region.id} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={eventRegions.includes(region.id)}
                  onChange={() => toggleRegion(region.id)}
                />
                {region.name}
              </label>
            ))}
          </div>
        </details>
      ) : null}
      <button
        type="submit"
        className="lr-btn lr-btn-primary lr-btn-sm mt-3"
        disabled={busy || eventTitle.trim().length < 5}
      >
        Schedule event
      </button>
    </form>
  );
}
