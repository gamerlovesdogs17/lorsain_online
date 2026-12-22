"use client";

import type { ProfileAction, ProfileResponse } from "./profileShared";
import { LegislativeAdvocacy } from "./LegislativeAdvocacy";
import { LeaderMeetingForm } from "./LeaderMeetingForm";
import { LeaderEndorsementForm } from "./LeaderEndorsementForm";
import { LeaderCommitmentForm } from "./LeaderCommitmentForm";
import { LeaderEventForm } from "./LeaderEventForm";

export function LeaderActions({
  data,
  busy,
  postAction,
}: {
  data: ProfileResponse;
  busy: boolean;
  postAction: ProfileAction;
}) {
  return (
    <section className="lr-card lr-card-pad">
      <h2 className="lr-section-title">Leadership action desk</h2>
      <p className="lr-meta mt-1">
        Each action spends 1 of your actions and organizational capacity. Outcomes depend on
        priorities, relationships and funding.
      </p>

      <LegislativeAdvocacy data={data} busy={busy} postAction={postAction} />

      <div className="mt-4 grid gap-4 border-t border-[var(--lr-divider)] pt-4 md:grid-cols-2">
        <LeaderMeetingForm data={data} busy={busy} postAction={postAction} />
        <LeaderEndorsementForm data={data} busy={busy} postAction={postAction} />
      </div>

      <LeaderCommitmentForm data={data} busy={busy} postAction={postAction} />
      <LeaderEventForm data={data} busy={busy} postAction={postAction} />
    </section>
  );
}
