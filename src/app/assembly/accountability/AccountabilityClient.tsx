"use client";

import { useState } from "react";
import type { TerenaAccountabilityRead } from "@/lib/countries/ter/executive/accountability/read";
import type {
  TerenaEmergencyDeclaration,
  TerenaImpeachmentMotion,
  TerenaRecallMotion,
} from "@/lib/countries/ter/executive/accountability/rules";

const API = "/api/country/ter/executive?resource=accountability";

function VoteList({ votes }: { votes: Record<string, { choice: string }> }) {
  const rows = Object.values(votes);
  if (rows.length === 0) return <p className="lr-meta mt-1">No votes recorded yet.</p>;
  const counts = { for: 0, against: 0, abstain: 0 } as Record<string, number>;
  for (const row of rows) counts[row.choice] = (counts[row.choice] ?? 0) + 1;
  return (
    <p className="lr-meta mt-1">
      Recorded votes: {counts.for} for, {counts.against} against, {counts.abstain} abstaining.
    </p>
  );
}

function VoteButtons({
  busy,
  choices,
  onVote,
  labels,
}: {
  busy: boolean;
  choices: readonly string[];
  onVote: (choice: string) => Promise<void>;
  labels: Record<string, string>;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          disabled={busy}
          onClick={() => void onVote(choice)}
          className="rounded border border-[var(--lr-card-border)] px-3 py-1 text-sm hover:border-[var(--lr-accent,#b08d3f)] disabled:opacity-50"
        >
          {labels[choice] ?? choice}
        </button>
      ))}
    </div>
  );
}

function RecallCard({
  motion,
  model,
  busy,
  onVoteAssembly,
  onVoteNational,
}: {
  motion: TerenaRecallMotion;
  model: TerenaAccountabilityRead;
  busy: boolean;
  onVoteAssembly: (motionId: string, choice: string) => Promise<void>;
  onVoteNational: (motionId: string, choice: string) => Promise<void>;
}) {
  return (
    <article className="rounded border border-[var(--lr-card-border)] p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="lr-status">{motion.status.replaceAll("_", " ")}</span>
        <span className="lr-meta">
          {motion.targetName}
          {motion.targetParty ? ` · ${motion.targetParty}` : ""}
        </span>
      </div>
      <p className="mt-2 text-sm">
        Filed by {motion.filedByName} on turn {motion.filedTurn}.
        {motion.status === "assembly_vote"
          ? ` Assembly voting closes on turn ${motion.assemblyVotingEndsTurn}.`
          : null}
        {motion.status === "national_vote"
          ? ` The national vote closes on turn ${motion.nationalVoteEndsTurn ?? motion.assemblyVotingEndsTurn}.`
          : null}
      </p>
      <VoteList votes={motion.assemblyVotes} />
      {motion.nationalVotes ? <VoteList votes={motion.nationalVotes} /> : null}
      {motion.status === "assembly_vote" && model.viewer.canVoteAssembly ? (
        <VoteButtons
          busy={busy}
          choices={["for", "against", "abstain"]}
          onVote={(choice) => onVoteAssembly(motion.id, choice)}
          labels={{ for: "Refer recall", against: "Oppose referral", abstain: "Abstain" }}
        />
      ) : null}
      {motion.status === "national_vote" && model.viewer.characterId ? (
        <VoteButtons
          busy={busy}
          choices={["remove", "retain", "abstain"]}
          onVote={(choice) => onVoteNational(motion.id, choice)}
          labels={{ remove: "Vote to remove", retain: "Vote to retain", abstain: "Abstain" }}
        />
      ) : null}
    </article>
  );
}

function ImpeachmentCard({
  motion,
  model,
  busy,
  onVote,
}: {
  motion: TerenaImpeachmentMotion;
  model: TerenaAccountabilityRead;
  busy: boolean;
  onVote: (motionId: string, choice: string) => Promise<void>;
}) {
  return (
    <article className="rounded border border-[var(--lr-card-border)] p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="lr-status">{motion.status.replaceAll("_", " ")}</span>
        <span className="lr-meta">
          {motion.targetOfficeLabel ?? "President"}: {motion.targetName}
          {motion.targetParty ? ` · ${motion.targetParty}` : ""}
        </span>
      </div>
      <p className="mt-2 text-sm">
        Filed by {motion.filedByName} on turn {motion.filedTurn}.
        {motion.status === "assembly_vote"
          ? ` Assembly voting closes on turn ${motion.assemblyVotingEndsTurn}.`
          : null}
        {motion.status === "court" ? " The Constitutional Court is reviewing the case." : null}
      </p>
      <VoteList votes={motion.assemblyVotes} />
      {motion.status === "assembly_vote" && model.viewer.canVoteAssembly ? (
        <VoteButtons
          busy={busy}
          choices={["for", "against", "abstain"]}
          onVote={(choice) => onVote(motion.id, choice)}
          labels={{ for: "Vote to charge", against: "Oppose charges", abstain: "Abstain" }}
        />
      ) : null}
    </article>
  );
}

function EmergencyCard({
  emergency,
  model,
  busy,
  extensionDays,
  onExtensionDays,
  onAction,
  onVote,
}: {
  emergency: TerenaEmergencyDeclaration;
  model: TerenaAccountabilityRead;
  busy: boolean;
  extensionDays: number;
  onExtensionDays: (days: number) => void;
  onAction: (body: Record<string, unknown>) => Promise<void>;
  onVote: (motionId: string, choice: string) => Promise<void>;
}) {
  const openMotions = emergency.assemblyMotions.filter((row) => row.status === "open");
  return (
    <article className="rounded border border-[var(--lr-card-border)] p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="lr-status">{emergency.status.replaceAll("_", " ")}</span>
        <span className="lr-meta">
          Declared by {emergency.declaredByName} on turn {emergency.declaredTurn}
        </span>
      </div>
      <p className="mt-2 text-sm">{emergency.reason}</p>
      <p className="lr-meta mt-1">
        Current expiry turn {emergency.currentExpiresTurn}.
        {emergency.confirmationDeadlineTurn
          ? ` Assembly confirmation deadline is turn ${emergency.confirmationDeadlineTurn}.`
          : ""}
      </p>
      {openMotions.map((motion) => (
        <div key={motion.id} className="mt-3 rounded border border-[var(--lr-card-border)] p-3">
          <p className="text-sm">
            {motion.kind === "confirm"
              ? "Confirmation motion"
              : motion.kind === "extend"
                ? `Extension motion (${motion.requestedExtensionDays ?? 0} days)`
                : "Termination motion"}
            : voting closes on turn {motion.votingEndsTurn}.
          </p>
          <VoteList votes={motion.votes} />
          {model.viewer.canVoteAssembly ? (
            <VoteButtons
              busy={busy}
              choices={["for", "against", "abstain"]}
              onVote={(choice) => onVote(motion.id, choice)}
              labels={{ for: "Vote for", against: "Vote against", abstain: "Abstain" }}
            />
          ) : null}
        </div>
      ))}
      {emergency.status === "active" && model.viewer.isPresident ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="lr-meta text-sm">
            Extension days
            <input
              type="number"
              min={1}
              max={30}
              value={extensionDays}
              onChange={(event) => onExtensionDays(Number(event.target.value))}
              className="ml-2 w-20 rounded border border-[var(--lr-card-border)] px-2 py-1"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void onAction({
                action: "request_emergency_extension",
                emergencyId: emergency.id,
                days: extensionDays,
              })
            }
            className="rounded border border-[var(--lr-card-border)] px-3 py-1 text-sm disabled:opacity-50"
          >
            Request extension
          </button>
        </div>
      ) : null}
      {(emergency.status === "active" || emergency.status === "pending_confirmation") &&
      model.viewer.canVoteAssembly ? (
        <div className="mt-3">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void onAction({
                action: "file_emergency_termination",
                emergencyId: emergency.id,
              })
            }
            className="rounded border border-[var(--lr-card-border)] px-3 py-1 text-sm disabled:opacity-50"
          >
            Seek termination
          </button>
        </div>
      ) : null}
    </article>
  );
}

export function AccountabilityClient({
  initialModel,
  embedded = false,
}: {
  initialModel: TerenaAccountabilityRead | null;
  embedded?: boolean;
}) {
  const [model, setModel] = useState<TerenaAccountabilityRead | null>(initialModel);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState("");
  const [extensionDays, setExtensionDays] = useState(14);
  const [impeachTargetKey, setImpeachTargetKey] = useState(() => {
    const first = initialModel?.impeachmentTargets?.[0];
    return first ? `${first.office}:${first.officeId}` : "";
  });

  const refresh = async () => {
    const res = await fetch(API, { cache: "no-store" });
    if (res.ok) setModel((await res.json()) as TerenaAccountabilityRead);
  };

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setError(
          typeof data.error === "string" ? data.error : "The action could not be completed."
        );
      } else {
        setMessage(typeof data.message === "string" ? data.message : "Action recorded.");
        if (body.action === "declare_emergency") {
          setReason("");
          setScope("");
        }
      }
      await refresh();
    } catch {
      setError("The action could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  if (!model) {
    return (
      <section>
        <h1 className="text-2xl font-semibold">Constitutional accountability</h1>
        <p className="lr-alert lr-alert-error mt-4" role="alert">
          The accountability record could not be loaded. Please try again shortly.
        </p>
      </section>
    );
  }

  const activeEmergencies = model.emergencies.filter(
    (row) => row.status === "active" || row.status === "pending_confirmation"
  );
  const impeachmentTargets = model.impeachmentTargets ?? [];
  const selectedTarget =
    impeachmentTargets.find((row) => `${row.office}:${row.officeId}` === impeachTargetKey) ??
    impeachmentTargets[0] ??
    null;

  return (
    <section className="space-y-6" aria-live="polite">
      {embedded ? null : (
        <header>
          <p className="lr-kicker">National Assembly · Constitutional safeguards</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Constitutional accountability</h1>
          <p className="lr-lede mt-2 max-w-3xl text-sm text-[var(--lr-muted)]">
            The Assembly may refer a presidential recall by three fifths of its seats, then the
            voters decide in a national vote. Impeachment requires two thirds of Assembly seats and
            a Constitutional Court judgment. The Assembly may impeach the President, a Minister or
            the Speaker. A President may declare an emergency within the constitutional limits, with
            Assembly confirmation and expedited Court review.
          </p>
          <p className="lr-meta mt-2">Current turn {model.currentTurn}</p>
        </header>
      )}

      {message ? <div className="lr-alert">{message}</div> : null}
      {error ? (
        <div className="lr-alert lr-alert-error" role="alert">
          {error}
        </div>
      ) : null}

      <section aria-labelledby="recall-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="recall-heading" className="text-lg font-semibold">
            Presidential recall
          </h2>
          {model.viewer.canFileRecall ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void act({ action: "file_recall" })}
              className="lr-btn lr-btn-sm"
            >
              File recall referral
            </button>
          ) : null}
        </div>
        {model.recalls.length === 0 ? (
          <p className="lr-meta text-sm">No presidential recall has been filed.</p>
        ) : (
          model.recalls.map((motion) => (
            <RecallCard
              key={motion.id}
              motion={motion}
              model={model}
              busy={busy}
              onVoteAssembly={(motionId, choice) =>
                act({ action: "vote_recall_assembly", motionId, choice })
              }
              onVoteNational={(motionId, choice) =>
                act({ action: "vote_recall_national", motionId, choice })
              }
            />
          ))
        )}
      </section>

      <section aria-labelledby="impeachment-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="impeachment-heading" className="text-lg font-semibold">
            Impeachment
          </h2>
          {model.viewer.canFileImpeachment && selectedTarget ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="lr-meta text-sm">
                Officer
                <select
                  value={`${selectedTarget.office}:${selectedTarget.officeId}`}
                  onChange={(event) => setImpeachTargetKey(event.target.value)}
                  className="ml-2 rounded border border-[var(--lr-card-border)] px-2 py-1"
                >
                  {model.impeachmentTargets.map((target) => (
                    <option
                      key={`${target.office}:${target.officeId}`}
                      value={`${target.office}:${target.officeId}`}
                    >
                      {target.officeLabel}: {target.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void act({
                    action: "file_impeachment",
                    targetOffice: selectedTarget.office,
                    targetOfficeId: selectedTarget.officeId,
                  })
                }
                className="lr-btn lr-btn-sm"
              >
                File impeachment charges
              </button>
            </div>
          ) : null}
        </div>
        {model.impeachments.length === 0 ? (
          <p className="lr-meta text-sm">No impeachment proceeding is on record.</p>
        ) : (
          model.impeachments.map((motion) => (
            <ImpeachmentCard
              key={motion.id}
              motion={motion}
              model={model}
              busy={busy}
              onVote={(motionId, choice) =>
                act({ action: "vote_impeachment_assembly", motionId, choice })
              }
            />
          ))
        )}
      </section>

      <section aria-labelledby="emergency-heading" className="space-y-3">
        <h2 id="emergency-heading" className="text-lg font-semibold">
          Emergency authority
        </h2>
        {model.viewer.canDeclareEmergency ? (
          <div className="rounded border border-[var(--lr-card-border)] p-4">
            <label className="block text-sm">
              Reason for the declaration
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                rows={2}
                className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
              />
            </label>
            <label className="mt-2 block text-sm">
              Scope (optional)
              <input
                value={scope}
                onChange={(event) => setScope(event.target.value)}
                maxLength={300}
                className="mt-1 w-full rounded border border-[var(--lr-card-border)] px-2 py-1"
              />
            </label>
            <button
              type="button"
              disabled={busy || !reason.trim()}
              onClick={() =>
                void act({
                  action: "declare_emergency",
                  reason,
                  ...(scope.trim() ? { scope } : {}),
                })
              }
              className="lr-btn lr-btn-sm mt-3"
            >
              Declare emergency
            </button>
          </div>
        ) : null}
        {activeEmergencies.length === 0 ? (
          <p className="lr-meta text-sm">No national emergency is pending or active.</p>
        ) : (
          activeEmergencies.map((emergency) => (
            <EmergencyCard
              key={emergency.id}
              emergency={emergency}
              model={model}
              busy={busy}
              extensionDays={extensionDays}
              onExtensionDays={setExtensionDays}
              onAction={act}
              onVote={(motionId, choice) =>
                act({
                  action: "vote_emergency_assembly",
                  emergencyId: emergency.id,
                  motionId,
                  choice,
                })
              }
            />
          ))
        )}
      </section>
    </section>
  );
}
