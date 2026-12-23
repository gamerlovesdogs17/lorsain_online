"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatLorsainCompact, formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import {
  EVENT_KIND_LABELS,
  EVENT_STATUS_LABELS,
  PERMIT_LABELS,
  type DirectoryResponse,
  type EventView,
} from "./types";

export function EventsSection({ initialData }: { initialData: DirectoryResponse }) {
  const [data, setData] = useState(initialData);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/civil-society", { cache: "no-store" });
      if (!res.ok) return;
      setData((await res.json()) as DirectoryResponse);
    } catch {
      /* Keep the last rendered event list when a refresh fails. */
    }
  }, []);

  async function rsvp(event: EventView) {
    if (!event.orgSlug) return;
    setBusyId(event.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/civil-society/${event.orgSlug}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rsvp_event", eventId: event.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? "Could not record participation.");
      setNotice({ kind: "ok", text: `Participation recorded for "${event.title}".` });
      await reload();
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Could not record participation.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label="Civic events" className="space-y-4">
      <div className="lr-card lr-card-pad">
        <h2 className="lr-section-title">Civic events and mobilization</h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--lr-muted)]">
          Every entry below is a persisted organizational event with a sponsor, planned
          participation, permit status and, once finished, a recorded outcome. Nothing is listed
          here unless the event exists in the world record.
        </p>
      </div>

      {notice ? (
        <div className={`lr-alert ${notice.kind === "ok" ? "" : "lr-alert-error"}`} role="status">
          {notice.text}
        </div>
      ) : null}

      {data.events.length === 0 ? (
        <div className="lr-empty">No civic events have been organized in Terena yet.</div>
      ) : (
        <div className="space-y-3">
          {data.events.map((event) => (
            <article key={event.id} className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="lr-label">
                    {EVENT_KIND_LABELS[event.kind] ?? event.kind} ·{" "}
                    {event.orgSlug ? (
                      <Link href={`/civil-society/${event.orgSlug}`} className="lr-link">
                        {event.orgName}
                      </Link>
                    ) : (
                      event.orgName
                    )}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold leading-snug">{event.title}</h3>
                </div>
                <span className="lr-status shrink-0">
                  {EVENT_STATUS_LABELS[event.status] ?? event.status}
                </span>
              </div>
              {event.description ? (
                <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                  {event.description}
                </p>
              ) : null}
              <dl className="mt-3 grid gap-x-5 gap-y-1 text-sm sm:grid-cols-2">
                <div className="lr-kv">
                  <dt>Regions</dt>
                  <dd>{event.regionNames.join(", ") || "Nationwide"}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Schedule</dt>
                  <dd>
                    {event.status === "planned"
                      ? `Starts turn ${event.startTurn}, lasts ${event.durationTurns} turn${event.durationTurns === 1 ? "" : "s"}`
                      : `Turn ${event.startTurn} to ${event.endTurn}`}
                  </dd>
                </div>
                <div className="lr-kv">
                  <dt>Participation</dt>
                  <dd>
                    {formatLorsainNumber(event.actualParticipants)} recorded of{" "}
                    {formatLorsainNumber(event.plannedParticipants)} planned
                  </dd>
                </div>
                <div className="lr-kv">
                  <dt>Permit</dt>
                  <dd>{PERMIT_LABELS[event.permitStatus] ?? event.permitStatus}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Organizing cost</dt>
                  <dd>
                    {formatLorsainNumber(event.capacityCost)} capacity
                    {event.moneyCost > 0 ? ` and ${formatLorsainCompact(event.moneyCost)}` : ""}
                  </dd>
                </div>
                <div className="lr-kv">
                  <dt>Organized by</dt>
                  <dd>{event.createdByName}</dd>
                </div>
              </dl>
              {event.permitNote ? (
                <p className="mt-2 text-xs text-[var(--lr-muted)]">{event.permitNote}</p>
              ) : null}
              {event.outcomeSummary ? (
                <p className="mt-2 text-sm leading-relaxed">{event.outcomeSummary}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {data.viewer &&
                (event.status === "active" || event.status === "planned") &&
                event.orgSlug ? (
                  <button
                    type="button"
                    className="lr-btn lr-btn-primary lr-btn-sm"
                    disabled={busyId === event.id}
                    onClick={() => void rsvp(event)}
                  >
                    {busyId === event.id ? "Recording..." : "Participate (1 action)"}
                  </button>
                ) : null}
                {event.orgSlug ? (
                  <Link
                    href={`/civil-society/${event.orgSlug}`}
                    className="lr-btn lr-btn-ghost lr-btn-sm"
                  >
                    Sponsor profile
                  </Link>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
